import { emailTemplateContent } from './email-layouts'
import { applyTemplateHtml } from '../../shared/letter-design'
import {
  appointmentStarters,
  portalAppointmentStarterId,
  portalAppointmentStarter
} from '../../shared/appointment-samples'
import { mailingDraft } from './mailing-drafts'
import { marketingEmailSchema } from '../../shared/validation'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient, QueryResultRow } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { CheckoutQuestion } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type {
  Broadcast,
  BroadcastPreview,
  CheckoutTriggerForm,
  Contact,
  Delivery,
  MarketingEmail,
  MarketingEmailOption,
  MarketingPage,
  Purpose,
  SequenceSummary,
  Segment,
  SignupForm,
  SignupFormOption,
  Workflow
} from '../../shared/types'
import type {
  BroadcastInput,
  ContactListQuery,
  ContactSegmentsInput,
  EditContactInput,
  MarketingEmailInput,
  PurposeListQuery,
  SegmentInput,
  SendBroadcastInput,
  SignupTrigger,
  WorkflowDraftInput,
  WorkflowInput,
  WorkflowListQuery,
  WorkflowTrigger
} from '../../shared/validation'
import { previewMarketingEmail } from './letter-proof'
import { lockContact } from './contact-access'
import { stopContact } from './consent-history'
import { hasPurposePermission, requirePurpose } from './purposes'
import { requireAppointmentWorkflowProduct } from './appointment-workflows'
import { durationMinutes } from '../../shared/workflow-timing'
import { signupFormHasPurpose, validSignupCondition } from '../../shared/signup-form'
import type { MarketingRecords, MarketingResource } from '../../shared/records'

type Query = { search: string; page: number }
type Choice = { id: string; name: string }

export async function paginated<T extends QueryResultRow>(
  select: string,
  from: string,
  where: string,
  order: string,
  storeId: string,
  query: Query,
  filterArgs: (string | null)[] = []
): Promise<MarketingPage<T>> {
  const args = [storeId, `%${query.search}%`, ...filterArgs]
  const [[count], items] = await Promise.all([
    rows<{ count: number }>(`SELECT count(*)::int AS count FROM ${from} WHERE ${where}`, args),
    rows<T>(`SELECT ${select} FROM ${from} WHERE ${where} ORDER BY ${order} LIMIT 20 OFFSET $${args.length + 1}`, [
      ...args,
      (query.page - 1) * 20
    ])
  ])
  return { items, total: count?.count ?? 0, page: query.page }
}

const contactRecord = {
  select: `c.id,c.email,c.name,c.first_name AS "firstName",c.last_name AS "lastName",c.phone,c.locale,c.status,
   EXISTS(SELECT 1 FROM marketing.client_contact WHERE store_id=c.store_id AND contact_id=c.id) AS client,
   ARRAY(SELECT purpose_id FROM marketing.permission WHERE contact_id=c.id AND granted_at IS NOT NULL AND (withdrawn_at IS NULL OR granted_at>withdrawn_at)) AS purposes,
   (c.status IN ('unsubscribed','suppressed') OR (c.status='pending' AND c.withdrawn_at IS NOT NULL)) AS "invitationBlocked",
   ARRAY(SELECT purpose_id FROM marketing.permission p WHERE p.store_id=c.store_id AND p.contact_id=c.id AND p.withdrawn_at IS NOT NULL
         AND (p.granted_at IS NULL OR p.granted_at<=p.withdrawn_at)) AS "withdrawnPurposes",
   ARRAY(SELECT i.purpose_id FROM marketing.topic_invitation i WHERE i.store_id=c.store_id AND i.contact_id=c.id
         AND i.confirmed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() AND NOT EXISTS (
           SELECT 1 FROM marketing.permission p WHERE p.store_id=i.store_id AND p.contact_id=i.contact_id AND p.purpose_id=i.purpose_id
         )) AS "pendingInvitations",
   EXISTS(SELECT 1 FROM products.orders o WHERE o.store_id=c.store_id AND lower(o.email)=c.email AND o.status IN ('paid','accepted')
          AND o.total>0 AND o.snapshot->>'storeMode'='live' AND o.snapshot->>'planningChangeAppointmentId' IS NULL) AS customer,
   ARRAY(SELECT segment_id FROM marketing.membership WHERE contact_id=c.id) AS segments,
   ARRAY(SELECT workflow_id FROM marketing.enrollment WHERE contact_id=c.id) AS workflows`,
  from: 'marketing.contact c',
  prefix: 'c.'
}
const segmentRecord = {
  select: 's.id,s.name,s.color,(SELECT count(*)::int FROM marketing.membership m WHERE m.segment_id=s.id) AS members',
  from: 'marketing.segment s',
  prefix: 's.'
}
const workflowRecord = {
  select: `w.id,w.name,w.kind,w.in_download_section AS "inDownloadSection",w.revision,w.paused,w.draft IS NOT NULL AS draft,
      w.archived_at IS NOT NULL AS archived,
      COALESCE(v.purpose_id,NULLIF(w.draft->>'purposeId','')) AS "purposeId",
      COALESCE(v.appointment_trigger,w.draft->'appointmentTrigger') AS "appointmentTrigger",
      COALESCE(w.draft->'steps',(SELECT jsonb_agg(step - 'copy' - 'segmentName' ORDER BY position)
        FROM jsonb_array_elements(v.steps) WITH ORDINALITY AS items(step,position)),'[]') AS steps,
      COALESCE(w.draft->'triggers',(SELECT jsonb_agg(jsonb_build_object('type','checkout-opt-in','formId',t.form_id,'questionId',t.question_id)
        ORDER BY t.form_id,t.question_id) FROM marketing.workflow_checkout_trigger t WHERE t.workflow_id=w.id), '[]') AS triggers,
      ARRAY(SELECT t.form_id FROM marketing.signup_workflow_trigger t WHERE t.store_id=w.store_id AND t.workflow_id=w.id ORDER BY t.form_id) AS "signupFormIds",
      COALESCE(w.draft->'signupTriggers',(SELECT jsonb_agg(jsonb_build_object('formId',t.form_id,'condition',t.condition) ORDER BY t.form_id)
        FROM marketing.signup_workflow_trigger t WHERE t.store_id=w.store_id AND t.workflow_id=w.id),'[]') AS "signupTriggers",
      CASE WHEN w.kind='appointment'
        THEN (SELECT count(*)::int FROM marketing.appointment_run r WHERE r.workflow_id=w.id)
        ELSE (SELECT count(*)::int FROM marketing.enrollment e WHERE e.workflow_id=w.id) END AS enrolled`,
  from: 'marketing.workflow w LEFT JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision',
  prefix: 'w.'
}
const purposeRecord = {
  select: `id,name,label,color,invitation_email_id AS "invitationEmailId",
 (SELECT count(*)::int FROM marketing.permission x JOIN marketing.contact c ON c.id=x.contact_id WHERE x.purpose_id=purpose.id AND c.status='confirmed' AND x.granted_at IS NOT NULL AND (x.withdrawn_at IS NULL OR x.granted_at>x.withdrawn_at)) AS confirmed,
 (SELECT count(DISTINCT contact_id)::int FROM marketing.topic_invitation i WHERE i.purpose_id=purpose.id AND i.confirmed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() AND NOT EXISTS (SELECT 1 FROM marketing.permission x WHERE x.contact_id=i.contact_id AND x.purpose_id=i.purpose_id AND x.granted_at IS NOT NULL AND (x.withdrawn_at IS NULL OR x.granted_at>x.withdrawn_at))) AS pending,
 ARRAY(SELECT f.name FROM marketing.signup_form f WHERE f.store_id=purpose.store_id AND (f.purpose_id=purpose.id OR f.guide->>'newsletterId'=purpose.id OR EXISTS(SELECT 1 FROM jsonb_array_elements(f.questions) q WHERE q->>'purposeId'=purpose.id)) UNION SELECT w.name FROM marketing.workflow w LEFT JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision WHERE w.store_id=purpose.store_id AND w.archived_at IS NULL AND (w.draft->>'purposeId'=purpose.id OR v.purpose_id=purpose.id)) AS uses`,
  from: 'marketing.purpose',
  prefix: ''
}
const signupFormRecord = {
  select: 'id,name,slug,purpose_id AS "purposeId",copy,published,revision,questions',
  from: 'marketing.signup_form',
  prefix: ''
}
const emailRecord = { select: 'id,name,kind,revision,copy', from: 'marketing.email_definition', prefix: '' }
const broadcastRecord = {
  select: `(SELECT count(*)::int FROM marketing.delivery d WHERE d.broadcast_id=b.id AND d.status='delivered') AS delivered,
 (SELECT count(*)::int FROM marketing.delivery d WHERE d.broadcast_id=b.id AND d.status IN ('failed','bounced','complained')) AS failed,b.id,b.name,s.name AS segment,s.color AS "segmentColor",p.name AS purpose,p.color AS "purposeColor",b.recipient_count AS recipients,b.created_at AS "createdAt"`,
  from: 'marketing.broadcast b LEFT JOIN marketing.segment s ON s.id=b.segment_id LEFT JOIN marketing.purpose p ON p.id=b.purpose_id',
  prefix: 'b.'
}
const detailQueries = {
  contacts: contactRecord,
  segments: segmentRecord,
  workflows: workflowRecord,
  purposes: purposeRecord,
  'signup-forms': signupFormRecord,
  emails: emailRecord,
  broadcasts: broadcastRecord
}
export async function getMarketingRecord<Resource extends MarketingResource>(
  storeId: string,
  resource: Resource,
  id: string
) {
  const { select, from, prefix } = detailQueries[resource]
  const [record] = await rows<MarketingRecords[Resource]>(
    `SELECT ${select} FROM ${from} WHERE ${prefix}store_id=$1 AND ${prefix}id=$2 ${resource === 'signup-forms' ? 'AND guide IS NULL' : ''}`,
    [storeId, id]
  )
  if (!record) {
    throw notFound()
  }
  return record
}

export const listContacts = (storeId: string, query: ContactListQuery) =>
  paginated<Contact>(
    contactRecord.select,
    contactRecord.from,
    `c.store_id=$1 AND (c.email ILIKE $2 OR c.name ILIKE $2)
     AND ($3::text IS NULL OR EXISTS (
       SELECT 1 FROM marketing.membership m WHERE m.store_id=c.store_id AND m.contact_id=c.id AND m.segment_id=$3
     ))
     AND ($4::text IS NULL OR c.status=$4)`,
    'lower(c.name),c.email,c.id',
    storeId,
    query,
    [query.segmentId ?? null, query.optIn ?? null]
  )
export const listSegments = (storeId: string, query: Query) =>
  paginated<Segment>(
    segmentRecord.select,
    segmentRecord.from,
    's.store_id=$1 AND s.name ILIKE $2',
    'lower(s.name),s.id',
    storeId,
    query
  )
export const listWorkflows = (storeId: string, query: WorkflowListQuery) =>
  paginated<Workflow>(
    workflowRecord.select,
    workflowRecord.from,
    `w.store_id=$1 AND w.name ILIKE $2 AND w.archived_at IS ${query.status === 'archived' ? 'NOT NULL' : 'NULL'}`,
    'lower(w.name),w.id',
    storeId,
    query
  )
export function listSequences(storeId: string, query: WorkflowListQuery) {
  return paginated<SequenceSummary>(
    'id,name,kind,section,revision,status,count,purpose,purpose_color AS "purposeColor"',
    `(
      SELECT f.store_id,f.id,f.name,'guide' AS kind,'guide' AS section,f.revision,
        CASE WHEN f.published THEN 'published' ELSE 'draft' END AS status,NULL::text AS purpose,NULL::text AS purpose_color,
        (SELECT count(*)::int FROM marketing.delivery d WHERE d.guide_form_id=f.id) AS count
      FROM marketing.signup_form f WHERE f.guide IS NOT NULL
      UNION ALL
      SELECT w.store_id,w.id,w.name,w.kind,CASE WHEN w.in_download_section THEN 'guide' ELSE w.kind END,w.revision,
        CASE WHEN w.archived_at IS NOT NULL THEN 'archived' WHEN w.draft IS NOT NULL THEN 'draft'
             WHEN w.paused THEN 'paused' ELSE 'published' END,p.name,p.color,
        CASE WHEN w.kind='appointment' THEN (SELECT count(*)::int FROM marketing.appointment_run r WHERE r.workflow_id=w.id)
             ELSE (SELECT count(*)::int FROM marketing.enrollment e WHERE e.workflow_id=w.id) END
      FROM marketing.workflow w
      LEFT JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
      LEFT JOIN marketing.purpose p ON p.store_id=w.store_id AND p.id=COALESCE(v.purpose_id,NULLIF(w.draft->>'purposeId',''))
    ) sequences`,
    `store_id=$1 AND name ILIKE $2 AND status ${query.status === 'archived' ? '=' : '<>'} 'archived'`,
    "CASE section WHEN 'guide' THEN 1 WHEN 'appointment' THEN 2 ELSE 3 END,lower(name),id",
    storeId,
    query
  )
}
export const listPurposes = (storeId: string, query: PurposeListQuery) =>
  paginated<Purpose>(
    purposeRecord.select,
    purposeRecord.from,
    'store_id=$1 AND name ILIKE $2',
    `${query.sortBy === 'name' ? 'lower(name)' : 'created_at'} ${query.sortDir === 'asc' ? 'ASC' : 'DESC'},id`,
    storeId,
    query
  )
export const listSignupForms = (storeId: string, query: Query) =>
  paginated<SignupForm>(
    signupFormRecord.select,
    signupFormRecord.from,
    'guide IS NULL AND store_id=$1 AND name ILIKE $2',
    'lower(name),id',
    storeId,
    query
  )

export const listMarketingEmails = (storeId: string, query: Query) =>
  paginated<MarketingEmail>(
    emailRecord.select,
    emailRecord.from,
    'store_id=$1 AND name ILIKE $2',
    'lower(name),id',
    storeId,
    query
  )
export const listMarketingEmailOptions = (storeId: string) =>
  rows<MarketingEmailOption>(
    'SELECT id,name,kind FROM marketing.email_definition WHERE store_id=$1 AND is_template AND archived_at IS NULL ORDER BY lower(name),id',
    [storeId]
  )
export const listBroadcasts = (storeId: string, query: Query) =>
  paginated<Broadcast>(
    broadcastRecord.select,
    broadcastRecord.from,
    'b.store_id=$1 AND b.name ILIKE $2',
    'b.created_at DESC,b.id',
    storeId,
    query
  )
export const listDeliveries = (
  storeId: string,
  query: Query & { status?: string; broadcast?: string; internal?: boolean }
) =>
  paginated<Delivery>(
    'd.id,d.title,d.email,d.kind,d.status,d.error,d.created_at AS "createdAt"',
    `(SELECT d.id,d.store_id,c.email,COALESCE(b.name,w.name,f.name) AS title,d.broadcast_id,CASE
       WHEN d.segment_id IS NOT NULL THEN 'segment'
       WHEN v.steps->d.step->'action'->>'type'='wait' THEN 'wait'
       ELSE d.kind END AS kind,
       CASE WHEN d.status='queued' AND w.archived_at IS NOT NULL THEN 'skipped' ELSE d.status END AS status,
       d.error,d.created_at
       FROM marketing.delivery d JOIN marketing.contact c ON c.id=d.contact_id
       LEFT JOIN marketing.broadcast b ON b.id=d.broadcast_id LEFT JOIN marketing.signup_form f ON f.id=d.guide_form_id
       LEFT JOIN marketing.enrollment e ON e.id=d.enrollment_id
       LEFT JOIN marketing.workflow w ON w.id=e.workflow_id AND w.store_id=e.store_id
       LEFT JOIN marketing.workflow_version v ON v.workflow_id=e.workflow_id AND v.revision=e.revision
       UNION ALL
       SELECT a.id,r.store_id,r.email,w.name,NULL,'appointment',
         CASE WHEN a.status='queued' AND w.archived_at IS NOT NULL THEN 'skipped' ELSE a.status END,
         a.error,a.created_at
       FROM marketing.appointment_delivery a JOIN marketing.appointment_run r ON r.id=a.run_id
       JOIN marketing.workflow w ON w.id=r.workflow_id AND w.store_id=r.store_id) d`,
    `d.store_id=$1 AND (d.email ILIKE $2 OR d.title ILIKE $2) AND ($3::text IS NULL OR d.status=$3 OR ($3='failed' AND d.status IN ('bounced','complained'))) AND ($4::text IS NULL OR d.broadcast_id=$4) AND ($5::text='all' OR d.kind NOT IN ('wait','segment'))`,
    'd.created_at DESC,d.id',
    storeId,
    query,
    [query.status ?? null, query.broadcast ?? null, query.internal === false ? 'messages' : 'all']
  )
export async function marketingOptions(storeId: string) {
  const [segments, workflows, purposes] = await Promise.all([
    rows<Choice & { color: string | null }>(
      'SELECT id,name,color FROM marketing.segment WHERE store_id=$1 ORDER BY lower(name),id',
      [storeId]
    ),
    rows<Choice & { purposeId: string | null }>(
      `SELECT w.id,w.name,v.purpose_id AS "purposeId"
       FROM marketing.workflow w JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
       WHERE w.store_id=$1 AND w.kind='checkout' AND w.archived_at IS NULL ORDER BY lower(w.name),w.id`,
      [storeId]
    ),
    rows<Choice & Pick<Purpose, 'label' | 'color'>>(
      'SELECT id,name,label,color FROM marketing.purpose WHERE store_id=$1 ORDER BY lower(name),id',
      [storeId]
    )
  ])
  return { segments, workflows, purposes }
}

export const checkoutTriggerForms = (storeId: string) =>
  rows<CheckoutTriggerForm>(
    `SELECT f.id,f.name,f.archived,
       (SELECT jsonb_agg(jsonb_build_object('id',q->>'id','label',q->'label','purposeId',q->>'purposeId') ORDER BY position)
        FROM jsonb_array_elements(f.definition->'questions') WITH ORDINALITY AS items(q,position)
        WHERE q->>'type'='marketing') AS questions
     FROM products.checkout_form f
     WHERE f.store_id=$1 AND f.definition->'questions' @> '[{"type":"marketing"}]'
     ORDER BY f.archived,lower(f.name),f.id`,
    [storeId]
  )

export const checkoutWorkflowMatches = (storeId: string, formId: string, tx: PoolClient) =>
  rows<{ questionId: string; workflowId: string; purposeId: string | null }>(
    `SELECT t.question_id AS "questionId",t.workflow_id AS "workflowId",v.purpose_id AS "purposeId"
     FROM marketing.workflow_checkout_trigger t JOIN marketing.workflow w ON w.id=t.workflow_id
     JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
     WHERE t.store_id=$1 AND t.form_id=$2 AND w.archived_at IS NULL ORDER BY t.workflow_id`,
    [storeId, formId],
    tx
  )
function notFound() {
  return createError({ statusCode: 404, message: 'Marketing record not found' })
}
function uniqueName(error: unknown): never {
  if ((error as { code?: string }).code === '23505') {
    throw createError({ statusCode: 409, message: 'This name is already in use' })
  }
  throw error
}

export async function saveMarketingEmail(storeId: string, input: MarketingEmailInput, id?: string) {
  const copy = { ...input.copy, format: 'markdown' }
  const kind = input.kind ?? 'marketing'
  try {
    const [saved] = id
      ? await rows<MarketingEmail>(
          'UPDATE marketing.email_definition SET name=$3,copy=$4,revision=revision+1 WHERE store_id=$1 AND id=$2 AND kind=$5 RETURNING id,name,kind,revision,copy',
          [storeId, id, input.name, copy, kind]
        )
      : await rows<MarketingEmail>(
          'INSERT INTO marketing.email_definition(id,store_id,name,copy,kind) VALUES($1,$2,$3,$4,$5) RETURNING id,name,kind,revision,copy',
          [randomUUID(), storeId, input.name, copy, kind]
        )
    if (!saved) {
      throw notFound()
    }
    return saved
  } catch (error) {
    uniqueName(error)
  }
}

export async function saveSegment(storeId: string, input: string | SegmentInput, id?: string) {
  const name = typeof input === 'string' ? input : input.name
  const hasColor = typeof input !== 'string' && input.color !== undefined
  const color = typeof input === 'string' ? null : (input.color ?? null)
  try {
    const [saved] = id
      ? await rows<Choice & { color: string | null }>(
          'UPDATE marketing.segment SET name=$3,color=CASE WHEN $5 THEN $4 ELSE color END WHERE store_id=$1 AND id=$2 RETURNING id,name,color',
          [storeId, id, name, color, hasColor]
        )
      : await rows<Choice & { color: string | null }>(
          'INSERT INTO marketing.segment(id,store_id,name,color) VALUES($1,$2,$3,$4) RETURNING id,name,color',
          [randomUUID(), storeId, name, color]
        )
    if (!saved) {
      throw notFound()
    }
    return saved
  } catch (error) {
    uniqueName(error)
  }
}

export async function saveWorkflowDraft(storeId: string, input: WorkflowDraftInput, id?: string) {
  const { name, kind = 'checkout' } = input
  const args = [storeId, id ?? randomUUID(), name, kind, input]
  try {
    const [workflow] = await rows<{ id: string; revision: number }>(
      id
        ? `UPDATE marketing.workflow SET name=$3,kind=$4,draft=$5,in_download_section=(in_download_section AND $4='checkout')
           WHERE store_id=$1 AND id=$2 AND draft IS NOT NULL AND archived_at IS NULL RETURNING id,revision`
        : `INSERT INTO marketing.workflow(store_id,id,name,kind,draft,revision,paused)
           VALUES($1,$2,$3,$4,$5,0,true) RETURNING id,revision`,
      args
    )
    if (!workflow) {
      throw notFound()
    }
    return workflow
  } catch (error) {
    uniqueName(error)
  }
}

export async function saveWorkflow(storeId: string, input: WorkflowInput & { publish?: boolean }, id?: string) {
  try {
    return await transaction(async (tx) => {
      if (input.kind === 'appointment') {
        await requireAppointmentWorkflowProduct(storeId, input.appointmentTrigger.productId, tx, id)
      } else {
        await requirePurpose(storeId, input.purposeId, tx)
      }
      const kind = input.kind ?? 'checkout'
      const publish = input.publish ?? kind === 'checkout'
      const emailKind = kind === 'appointment' ? 'appointment' : 'marketing'
      const orderedSteps =
        input.kind === 'appointment'
          ? input.steps.toSorted((a, b) => {
              const offset = (step: typeof a) =>
                step.timing.reference === 'booking' ? Infinity : durationMinutes(step.timing.duration)
              return offset(b) - offset(a)
            })
          : input.steps
      const definitions = await rows<Pick<MarketingEmail, 'id' | 'copy'> & { html: string | null }>(
        'SELECT id,copy,html FROM marketing.email_definition WHERE store_id=$1 AND id=ANY($2::text[]) AND kind=$3',
        [storeId, orderedSteps.flatMap(({ action }) => (action.type === 'email' ? [action.emailId] : [])), emailKind],
        tx
      )
      const fallbackTemplate = kind === 'appointment' ? 'appointment' : 'newsletter'
      const copies = new Map(
        definitions.map((email) => [email.id, applyTemplateHtml(email.copy, email.html, fallbackTemplate)])
      )
      if (kind === 'appointment') {
        if (
          orderedSteps.some(({ action }) => action.type === 'email' && action.emailId === portalAppointmentStarterId)
        ) {
          copies.set(
            portalAppointmentStarterId,
            portalAppointmentStarter(await emailTemplateContent(storeId, 'appointment', tx)).copy
          )
        }
        for (const starter of appointmentStarters) {
          copies.set(starter.id, starter.copy)
        }
      }
      const targets = await rows<Choice>(
        'SELECT id,name FROM marketing.segment WHERE store_id=$1 AND id=ANY($2::text[]) FOR SHARE',
        [storeId, orderedSteps.flatMap(({ action }) => (action.type === 'add-to-segment' ? [action.segmentId] : []))],
        tx
      )
      const segmentNames = new Map(targets.map(({ id, name }) => [id, name]))
      const steps = orderedSteps.map((step) => {
        const { action } = step
        if (action.type === 'wait') {
          return step
        }
        if (action.type === 'add-to-segment') {
          const segmentName = segmentNames.get(action.segmentId)
          if (!segmentName || kind !== 'checkout') {
            throw createError({ statusCode: 409, data: { code: 'INVALID_WORKFLOW_SEGMENT' } })
          }
          return { ...step, segmentName }
        }
        const copy = copies.get(action.emailId)
        if (!copy) {
          throw notFound()
        }
        return { ...step, copy }
      })
      const [workflow] = id
        ? await rows<{ id: string; revision: number }>(
            `UPDATE marketing.workflow
             SET name=$3,revision=revision+1,kind=$4,paused=(draft IS NULL AND paused),draft=NULL,
                 in_download_section=(in_download_section AND $4='checkout')
             WHERE store_id=$1 AND id=$2 AND archived_at IS NULL
               AND ((draft IS NULL AND kind=$4) OR (draft IS NOT NULL AND $5))
             RETURNING id,revision`,
            [storeId, id, input.name, kind, input.publish === true],
            tx
          )
        : await rows<{ id: string; revision: number }>(
            'INSERT INTO marketing.workflow(id,store_id,name,revision,kind,paused) VALUES($1,$2,$3,1,$4,$5) RETURNING id,revision',
            [randomUUID(), storeId, input.name, kind, !publish],
            tx
          )
      if (!workflow) {
        throw notFound()
      }
      if (input.kind !== 'appointment') {
        const triggers =
          input.triggers ??
          (await rows<WorkflowTrigger>(
            `SELECT 'checkout-opt-in' AS type,form_id AS "formId",question_id AS "questionId"
           FROM marketing.workflow_checkout_trigger WHERE store_id=$1 AND workflow_id=$2`,
            [storeId, workflow.id],
            tx
          ))
        await replaceCheckoutTriggers(tx, storeId, workflow.id, input.purposeId, triggers)
        await replaceSignupTriggers(
          tx,
          storeId,
          workflow.id,
          input.purposeId,
          input.signupTriggers,
          input.signupFormIds
        )
      }
      await tx.query(
        `INSERT INTO marketing.workflow_version(workflow_id,revision,steps,store_id,purpose_id,appointment_trigger,published_at)
         VALUES($1,$2,$3,$4,$5,$6,statement_timestamp())`,
        [
          workflow.id,
          workflow.revision,
          JSON.stringify(steps),
          storeId,
          input.kind === 'appointment' ? null : input.purposeId,
          input.kind === 'appointment' ? input.appointmentTrigger : null
        ]
      )
      if (workflow.revision === 1 && kind === 'appointment' && publish) {
        await setWorkflowPaused(storeId, workflow.id, false, tx)
      }
      return workflow
    })
  } catch (error) {
    uniqueName(error)
  }
}

async function replaceSignupTriggers(
  tx: PoolClient,
  storeId: string,
  workflowId: string,
  purposeId: string,
  triggers?: SignupTrigger[],
  formIds?: string[]
) {
  const existing = triggers
    ? []
    : await rows<SignupTrigger>(
        'SELECT form_id AS "formId",condition FROM marketing.signup_workflow_trigger WHERE store_id=$1 AND workflow_id=$2',
        [storeId, workflowId],
        tx
      )
  const selected =
    triggers ??
    (formIds
      ? [...new Set(formIds)].map((formId) => ({
          formId,
          condition: existing.find((rule) => rule.formId === formId)?.condition ?? null
        }))
      : existing)
  const forms = await rows<Pick<SignupFormOption, 'id' | 'purposeId' | 'questions'>>(
    `SELECT id,COALESCE(purpose_id,guide->>'newsletterId') AS "purposeId",questions FROM marketing.signup_form WHERE store_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR SHARE`,
    [storeId, selected.map(({ formId }) => formId)],
    tx
  )
  const formsById = new Map(forms.map((form) => [form.id, form]))
  if (
    selected.some(({ formId, condition }) => {
      const form = formsById.get(formId)
      return !form || !signupFormHasPurpose(form, purposeId) || !validSignupCondition(form.questions, condition)
    })
  ) {
    throw createError({ statusCode: 409, data: { code: 'INVALID_SIGNUP_TRIGGER' } })
  }
  await tx.query('DELETE FROM marketing.signup_workflow_trigger WHERE store_id=$1 AND workflow_id=$2', [
    storeId,
    workflowId
  ])
  await tx.query(
    `INSERT INTO marketing.signup_workflow_trigger(store_id,workflow_id,form_id,condition)
     SELECT $1,$2,"formId",condition FROM jsonb_to_recordset($3::jsonb) AS forms("formId" text,condition jsonb)`,
    [storeId, workflowId, JSON.stringify(selected)]
  )
}

async function replaceCheckoutTriggers(
  tx: PoolClient,
  storeId: string,
  workflowId: string,
  purposeId: string,
  triggers: WorkflowTrigger[]
) {
  if (triggers.length) {
    const forms = await rows<{ id: string; archived: boolean; questions: CheckoutQuestion[] }>(
      `SELECT id,archived,definition->'questions' AS questions FROM products.checkout_form
       WHERE store_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR SHARE`,
      [storeId, triggers.map((trigger) => trigger.formId)],
      tx
    )
    const linked = await rows<{ formId: string; questionId: string }>(
      'SELECT form_id AS "formId",question_id AS "questionId" FROM marketing.workflow_checkout_trigger WHERE store_id=$1 AND workflow_id=$2',
      [storeId, workflowId],
      tx
    )
    for (const trigger of triggers) {
      const form = forms.find((item) => item.id === trigger.formId)
      if (
        !form?.questions.some(
          (item) => item.id === trigger.questionId && item.type === 'marketing' && item.purposeId === purposeId
        ) ||
        (form.archived &&
          !linked.some((item) => item.formId === trigger.formId && item.questionId === trigger.questionId))
      ) {
        throw createError({
          statusCode: 409,
          message: 'Select an available checkout signup question',
          data: { code: 'INVALID_CHECKOUT_TRIGGER' }
        })
      }
    }
  }
  await tx.query('DELETE FROM marketing.workflow_checkout_trigger WHERE store_id=$1 AND workflow_id=$2', [
    storeId,
    workflowId
  ])
  if (triggers.length) {
    await tx.query(
      `INSERT INTO marketing.workflow_checkout_trigger (store_id,workflow_id,form_id,question_id)
       SELECT $1,$2,form_id,question_id FROM unnest($3::text[],$4::text[]) AS pairs(form_id,question_id)`,
      [storeId, workflowId, triggers.map(({ formId }) => formId), triggers.map(({ questionId }) => questionId)]
    )
  }
}
export async function setWorkflowPaused(storeId: string, id: string, paused: boolean, tx?: PoolClient) {
  const [workflow] = await rows<{ paused: boolean }>(
    `UPDATE marketing.workflow
     SET paused=$3,activated_at=CASE WHEN kind='appointment' AND NOT $3
       THEN COALESCE(activated_at,statement_timestamp()) ELSE activated_at END
     WHERE store_id=$1 AND id=$2 AND draft IS NULL AND archived_at IS NULL RETURNING paused`,
    [storeId, id, paused],
    tx
  )
  if (!workflow) {
    throw notFound()
  }
  return workflow
}

export async function addMembership(tx: PoolClient, storeId: string, contactId: string, segmentId: string) {
  const result = await tx.query(
    `INSERT INTO marketing.membership(store_id,segment_id,contact_id)
     SELECT store_id,id,$3 FROM marketing.segment WHERE store_id=$1 AND id=$2
     ON CONFLICT (segment_id,contact_id) DO NOTHING`,
    [storeId, segmentId, contactId]
  )
  return result.rowCount
}
export async function setMembership(
  storeId: string,
  segmentId: string,
  contactId: string,
  add: boolean,
  actorEmail?: string
) {
  return transaction(async (tx) => {
    await lockContact(tx, storeId, contactId, actorEmail)
    if (
      !(await rows('SELECT id FROM marketing.segment WHERE store_id=$1 AND id=$2', [storeId, segmentId], tx)).length
    ) {
      throw notFound()
    }
    if (add) {
      await addMembership(tx, storeId, contactId, segmentId)
    } else {
      await tx.query('DELETE FROM marketing.membership WHERE store_id=$1 AND segment_id=$2 AND contact_id=$3', [
        storeId,
        segmentId,
        contactId
      ])
    }
    return { success: true }
  })
}
async function applyContactSegments(tx: PoolClient, storeId: string, contactId: string, changes: ContactSegmentsInput) {
  const requested = [...changes.add, ...changes.remove]
  const segments = await rows(
    'SELECT id FROM marketing.segment WHERE store_id=$1 AND id=ANY($2::text[]) FOR KEY SHARE',
    [storeId, requested],
    tx
  )
  if (segments.length !== requested.length) {
    throw notFound()
  }
  await tx.query(
    'DELETE FROM marketing.membership WHERE store_id=$1 AND contact_id=$2 AND segment_id=ANY($3::text[])',
    [storeId, contactId, changes.remove]
  )
  await tx.query(
    `INSERT INTO marketing.membership(store_id,segment_id,contact_id)
       SELECT store_id,id,$2 FROM marketing.segment WHERE store_id=$1 AND id=ANY($3::text[])
       ON CONFLICT (segment_id,contact_id) DO NOTHING`,
    [storeId, contactId, changes.add]
  )
  const memberships = await rows<{ segment_id: string }>(
    'SELECT segment_id FROM marketing.membership WHERE store_id=$1 AND contact_id=$2 ORDER BY segment_id',
    [storeId, contactId],
    tx
  )
  return { segmentIds: memberships.map(({ segment_id }) => segment_id) }
}

export async function changeContactSegments(
  storeId: string,
  contactId: string,
  changes: ContactSegmentsInput,
  actorEmail?: string
) {
  return transaction(async (tx) => {
    await lockContact(tx, storeId, contactId, actorEmail)
    return applyContactSegments(tx, storeId, contactId, changes)
  })
}

export async function editContact(
  storeId: string,
  contactId: string,
  input: EditContactInput,
  actor: { id: string; email: string }
) {
  return transaction(async (tx) => {
    await lockContact(tx, storeId, contactId, actor.email)
    const result = await applyContactSegments(tx, storeId, contactId, input.segments)
    if (input.removeOptIn) {
      await stopContact(tx, contactId, 'unsubscribed', 'admin', actor.id)
    }
    return result
  })
}
export async function queueWorkflowStep(tx: PoolClient, enrollmentId: string, step: number) {
  const result = await tx.query(
    `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,enrollment_id,step,copy,segment_id,due_at,created_at)
     SELECT $2,e.store_id,e.contact_id,$3,'workflow',e.id,$4,v.steps->$4::integer->'copy',
            v.steps->$4::integer->'action'->>'segmentId',
            now() + make_interval(mins => (v.steps->$4::integer->>'waitMinutes')::integer),statement_timestamp()
     FROM marketing.enrollment e JOIN marketing.workflow_version v ON v.workflow_id=e.workflow_id AND v.revision=e.revision
     WHERE e.id=$1 AND e.state='active' AND v.steps->$4::integer IS NOT NULL
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [enrollmentId, randomUUID(), `workflow:${enrollmentId}:${step}`, step]
  )
  if (!result.rowCount) {
    await tx.query(
      `UPDATE marketing.enrollment e SET state='completed' WHERE id=$1 AND state='active'
       AND NOT EXISTS (
         SELECT 1 FROM marketing.workflow_version v WHERE v.workflow_id=e.workflow_id AND v.revision=e.revision
         AND v.steps->$2::integer IS NOT NULL
       )`,
      [enrollmentId, step]
    )
  }
}
export async function enroll(
  tx: PoolClient,
  storeId: string,
  contactId: string,
  workflowId: string,
  sourcePurposeId?: string
) {
  const [workflow] = await rows<{ revision: number; purpose_id: string | null }>(
    `SELECT v.revision,v.purpose_id FROM marketing.workflow w
     JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
     WHERE w.store_id=$1 AND w.id=$2 AND w.kind='checkout' AND w.archived_at IS NULL FOR SHARE OF w`,
    [storeId, workflowId],
    tx
  )
  if (!workflow && !sourcePurposeId) {
    throw notFound()
  }
  if (
    !workflow?.purpose_id ||
    (sourcePurposeId && workflow.purpose_id !== sourcePurposeId) ||
    !(await hasPurposePermission(tx, storeId, contactId, workflow.purpose_id))
  ) {
    if (sourcePurposeId) {
      return false
    }
    throw createError({ statusCode: 409, message: 'The contact must confirm this consent purpose' })
  }
  const [enrollment] = await rows<{ id: string }>(
    `INSERT INTO marketing.enrollment(id,store_id,contact_id,workflow_id,revision)
     VALUES($4,$1,$3,$2,$5)
     ON CONFLICT(workflow_id,contact_id) DO NOTHING RETURNING id`,
    [storeId, workflowId, contactId, randomUUID(), workflow.revision],
    tx
  )
  if (enrollment) {
    await queueWorkflowStep(tx, enrollment.id, 0)
  }
  return !!enrollment
}
export async function enrollManually(storeId: string, workflowId: string, contactId: string, actorEmail?: string) {
  return transaction(async (tx) => {
    const contact = await lockContact(tx, storeId, contactId, actorEmail)
    if (contact.status !== 'confirmed') {
      throw createError({ statusCode: 409, message: 'The contact must confirm this consent purpose' })
    }
    return { enrolled: await enroll(tx, storeId, contactId, workflowId) }
  })
}

async function audience(storeId: string, segmentId: string | null, purposeId: string, tx?: PoolClient) {
  if (segmentId) {
    const [segment] = await rows(
      'SELECT id FROM marketing.segment WHERE store_id=$1 AND id=$2',
      [storeId, segmentId],
      tx
    )
    if (!segment) {
      throw notFound()
    }
  }
  const [result] = await rows<{ recipients: string[]; total: number }>(
    `SELECT count(*)::int AS total,
 COALESCE(array_agg(c.id ORDER BY c.id) FILTER (WHERE c.status='confirmed' AND p.granted_at IS NOT NULL AND (p.withdrawn_at IS NULL OR p.granted_at>p.withdrawn_at)),ARRAY[]::text[]) AS recipients
 FROM marketing.contact c LEFT JOIN marketing.permission p ON p.store_id=c.store_id AND p.contact_id=c.id AND p.purpose_id=$3
 WHERE c.store_id=$1 AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM marketing.membership m WHERE m.segment_id=$2 AND m.contact_id=c.id))`,
    [storeId, segmentId, purposeId],
    tx
  )
  return result!
}
export async function marketingRecipients(
  storeId: string,
  segmentId: string | null,
  purposeId: string,
  tx?: PoolClient
) {
  return (await audience(storeId, segmentId, purposeId, tx)).recipients
}

async function getBroadcastEmail(storeId: string, input: BroadcastInput, tx?: PoolClient) {
  if (input.draftId) {
    const { content, revision } = await mailingDraft(storeId, input.draftId, tx)
    if (content.segmentId !== input.segmentId || content.purposeId !== input.purposeId || content.name !== input.name) {
      throw createError({ statusCode: 409 })
    }
    const email = parseInput(marketingEmailSchema, { kind: 'marketing', name: content.name, copy: content.copy })
    return { revision, copy: { ...email.copy, format: 'markdown' as const } }
  }
  const emailId = input.emailId
  const [email] = await rows<MarketingEmail & { html: string | null }>(
    `SELECT id,name,kind,revision,copy,html FROM marketing.email_definition WHERE store_id=$1 AND id=$2 AND kind='marketing'`,
    [storeId, emailId],
    tx
  )
  if (!email) {
    throw notFound()
  }
  return { ...email, copy: applyTemplateHtml(email.copy, email.html, 'newsletter') }
}

export async function previewBroadcast(storeId: string, input: BroadcastInput): Promise<BroadcastPreview> {
  const [email, selection] = await Promise.all([
    getBroadcastEmail(storeId, input),
    audience(storeId, input.segmentId, input.purposeId),
    requirePurpose(storeId, input.purposeId)
  ])
  const messages: BroadcastPreview['messages'] = {}
  for (const language of ['en', 'nl'] as const) {
    if (email.copy[language].subject) {
      messages[language] = await previewMarketingEmail(storeId, email.copy[language], language, email.copy.format)
    }
  }
  return {
    count: selection.recipients.length,
    excluded: selection.total - selection.recipients.length,
    emailRevision: email.revision,
    messages
  }
}

export async function queueBroadcast(storeId: string, input: SendBroadcastInput) {
  return transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`marketing-broadcast:${input.requestId}`])
    const [previous] = await rows<{ id: string; recipients: number }>(
      'SELECT id,recipient_count AS recipients FROM marketing.broadcast WHERE store_id=$1 AND id=$2',
      [storeId, input.requestId],
      tx
    )
    if (previous) {
      return previous
    }
    if (input.draftId && input.requestId !== input.draftId) {
      throw createError({ statusCode: 400 })
    }
    const email = await getBroadcastEmail(storeId, input, tx)
    if (email.revision !== input.expectedEmailRevision) {
      throw createError({ statusCode: 409, message: 'The email changed. Preview the send again.' })
    }
    await requirePurpose(storeId, input.purposeId, tx)
    const recipients = await marketingRecipients(storeId, input.segmentId, input.purposeId, tx)
    if (recipients.length !== input.expectedCount) {
      throw createError({ statusCode: 409, message: 'The audience changed. Preview the send again.' })
    }
    await tx.query(
      'INSERT INTO marketing.broadcast(id,store_id,segment_id,name,copy,recipient_count,purpose_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [input.requestId, storeId, input.segmentId, input.name, email.copy, recipients.length, input.purposeId]
    )
    await tx.query(
      `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,broadcast_id,copy)
       SELECT ids.id,$1,ids.contact,$2 || ':' || ids.contact,'broadcast',$2,$3
       FROM unnest($4::text[], $5::text[]) AS ids(id,contact)`,
      [storeId, input.requestId, email.copy, recipients.map(() => randomUUID()), recipients]
    )
    if (input.draftId) {
      await tx.query('DELETE FROM marketing.mailing_draft WHERE store_id=$1 AND id=$2', [storeId, input.draftId])
    }
    return { id: input.requestId, recipients: recipients.length }
  })
}
