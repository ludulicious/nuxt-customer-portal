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
  Segment,
  Workflow
} from '../../shared/types'
import type {
  BroadcastInput,
  MarketingEmailInput,
  SendBroadcastInput,
  WorkflowInput,
  WorkflowTrigger
} from '../../shared/validation'
import { renderMarketingEmail } from './email-content'

type Query = { search: string; page: number }
type Choice = { id: string; name: string }

export async function paginated<T extends QueryResultRow>(
  select: string,
  from: string,
  where: string,
  order: string,
  storeId: string,
  query: Query
): Promise<MarketingPage<T>> {
  const args = [storeId, `%${query.search}%`]
  const [[count], items] = await Promise.all([
    rows<{ count: number }>(`SELECT count(*)::int AS count FROM ${from} WHERE ${where}`, args),
    rows<T>(`SELECT ${select} FROM ${from} WHERE ${where} ORDER BY ${order} LIMIT 20 OFFSET $3`, [
      ...args,
      (query.page - 1) * 20
    ])
  ])
  return { items, total: count?.count ?? 0, page: query.page }
}

export const listContacts = (storeId: string, query: Query) =>
  paginated<Contact>(
    `c.id,c.email,c.name,c.locale,c.status,
   EXISTS(SELECT 1 FROM products.orders o WHERE o.store_id=c.store_id AND o.email=c.email AND o.status IN ('paid','accepted')
          AND o.total>0 AND o.snapshot->>'storeMode'='live' AND o.snapshot->>'planningChangeAppointmentId' IS NULL) AS customer,
   ARRAY(SELECT segment_id FROM marketing.membership WHERE contact_id=c.id) AS segments,
   ARRAY(SELECT workflow_id FROM marketing.enrollment WHERE contact_id=c.id) AS workflows`,
    'marketing.contact c',
    'c.store_id=$1 AND (c.email ILIKE $2 OR c.name ILIKE $2)',
    'lower(c.name),c.email,c.id',
    storeId,
    query
  )
export const listSegments = (storeId: string, query: Query) =>
  paginated<Segment>(
    "s.id,s.name,(SELECT count(*)::int FROM marketing.membership m JOIN marketing.contact c ON c.id=m.contact_id WHERE m.segment_id=s.id AND c.status='confirmed') AS recipients",
    'marketing.segment s',
    's.store_id=$1 AND s.name ILIKE $2',
    'lower(s.name),s.id',
    storeId,
    query
  )
export const listWorkflows = (storeId: string, query: Query) =>
  paginated<Workflow>(
    `w.id,w.name,w.revision,w.paused,
      (SELECT jsonb_agg(step - 'copy' ORDER BY position) FROM jsonb_array_elements(v.steps) WITH ORDINALITY AS items(step,position)) AS steps,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('type','checkout-opt-in','formId',t.form_id,'questionId',t.question_id)
        ORDER BY t.form_id,t.question_id) FROM marketing.workflow_checkout_trigger t WHERE t.workflow_id=w.id), '[]') AS triggers,
      (SELECT count(*)::int FROM marketing.enrollment e WHERE e.workflow_id=w.id) AS enrolled`,
    'marketing.workflow w JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision',
    'w.store_id=$1 AND w.name ILIKE $2',
    'lower(w.name),w.id',
    storeId,
    query
  )
export const listMarketingEmails = (storeId: string, query: Query) =>
  paginated<MarketingEmail>(
    'id,name,revision,copy',
    'marketing.email_definition',
    'store_id=$1 AND name ILIKE $2',
    'lower(name),id',
    storeId,
    query
  )
export const listMarketingEmailOptions = (storeId: string) =>
  rows<MarketingEmailOption>(
    'SELECT id,name FROM marketing.email_definition WHERE store_id=$1 ORDER BY lower(name),id',
    [storeId]
  )
export const listBroadcasts = (storeId: string, query: Query) =>
  paginated<Broadcast>(
    'b.id,b.name,s.name AS segment,b.recipient_count AS recipients,b.created_at AS "createdAt"',
    'marketing.broadcast b JOIN marketing.segment s ON s.id=b.segment_id',
    'b.store_id=$1 AND b.name ILIKE $2',
    'b.created_at DESC,b.id',
    storeId,
    query
  )
export const listDeliveries = (storeId: string, query: Query) =>
  paginated<Delivery>(
    'd.id,c.email,d.kind,d.status,d.error,d.created_at AS "createdAt"',
    'marketing.delivery d JOIN marketing.contact c ON c.id=d.contact_id',
    'd.store_id=$1 AND c.email ILIKE $2',
    'd.created_at DESC,d.id',
    storeId,
    query
  )
export async function marketingOptions(storeId: string) {
  const [segments, workflows] = await Promise.all([
    rows<Choice>('SELECT id,name FROM marketing.segment WHERE store_id=$1 ORDER BY lower(name),id', [storeId]),
    rows<Choice>('SELECT id,name FROM marketing.workflow WHERE store_id=$1 ORDER BY lower(name),id', [storeId])
  ])
  return { segments, workflows }
}

export const checkoutTriggerForms = (storeId: string) =>
  rows<CheckoutTriggerForm>(
    `SELECT f.id,f.name,f.archived,
       (SELECT jsonb_agg(jsonb_build_object('id',q->>'id','label',q->'label') ORDER BY position)
        FROM jsonb_array_elements(f.definition->'questions') WITH ORDINALITY AS items(q,position)
        WHERE q->>'type'='marketing') AS questions
     FROM products.checkout_form f
     WHERE f.store_id=$1 AND f.definition->'questions' @> '[{"type":"marketing"}]'
     ORDER BY f.archived,lower(f.name),f.id`,
    [storeId]
  )

export const checkoutWorkflowMatches = (storeId: string, formId: string, tx: PoolClient) =>
  rows<{ questionId: string; workflowId: string }>(
    'SELECT question_id AS "questionId",workflow_id AS "workflowId" FROM marketing.workflow_checkout_trigger WHERE store_id=$1 AND form_id=$2 ORDER BY workflow_id',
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
  try {
    const [saved] = id
      ? await rows<MarketingEmail>(
          'UPDATE marketing.email_definition SET name=$3,copy=$4,revision=revision+1 WHERE store_id=$1 AND id=$2 RETURNING id,name,revision,copy',
          [storeId, id, input.name, copy]
        )
      : await rows<MarketingEmail>(
          'INSERT INTO marketing.email_definition(id,store_id,name,copy) VALUES($1,$2,$3,$4) RETURNING id,name,revision,copy',
          [randomUUID(), storeId, input.name, copy]
        )
    if (!saved) {
      throw notFound()
    }
    return saved
  } catch (error) {
    uniqueName(error)
  }
}

export async function saveSegment(storeId: string, name: string, id?: string) {
  try {
    const [saved] = id
      ? await rows<Choice>('UPDATE marketing.segment SET name=$3 WHERE store_id=$1 AND id=$2 RETURNING id,name', [
          storeId,
          id,
          name
        ])
      : await rows<Choice>('INSERT INTO marketing.segment(id,store_id,name) VALUES($1,$2,$3) RETURNING id,name', [
          randomUUID(),
          storeId,
          name
        ])
    if (!saved) {
      throw notFound()
    }
    return saved
  } catch (error) {
    uniqueName(error)
  }
}

export async function saveWorkflow(storeId: string, input: WorkflowInput, id?: string) {
  try {
    return await transaction(async (tx) => {
      const definitions = await rows<Pick<MarketingEmail, 'id' | 'copy'>>(
        'SELECT id,copy FROM marketing.email_definition WHERE store_id=$1 AND id=ANY($2::text[])',
        [storeId, input.steps.map((step) => step.action.emailId)],
        tx
      )
      const copies = new Map(definitions.map((email) => [email.id, email.copy]))
      const steps = input.steps.map((step) => {
        const copy = copies.get(step.action.emailId)
        if (!copy) {
          throw notFound()
        }
        return { ...step, copy }
      })
      const [workflow] = id
        ? await rows<{ id: string; revision: number }>(
            'UPDATE marketing.workflow SET name=$3,revision=revision+1 WHERE store_id=$1 AND id=$2 RETURNING id,revision',
            [storeId, id, input.name],
            tx
          )
        : await rows<{ id: string; revision: number }>(
            'INSERT INTO marketing.workflow(id,store_id,name,revision) VALUES($1,$2,$3,1) RETURNING id,revision',
            [randomUUID(), storeId, input.name],
            tx
          )
      if (!workflow) {
        throw notFound()
      }
      if (input.triggers) {
        await replaceCheckoutTriggers(tx, storeId, workflow.id, input.triggers)
      }
      await tx.query('INSERT INTO marketing.workflow_version(workflow_id,revision,steps) VALUES($1,$2,$3)', [
        workflow.id,
        workflow.revision,
        JSON.stringify(steps)
      ])
      return workflow
    })
  } catch (error) {
    uniqueName(error)
  }
}

async function replaceCheckoutTriggers(
  tx: PoolClient,
  storeId: string,
  workflowId: string,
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
        !form?.questions.some((item) => item.id === trigger.questionId && item.type === 'marketing') ||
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
export async function setWorkflowPaused(storeId: string, id: string, paused: boolean) {
  const [workflow] = await rows<{ paused: boolean }>(
    'UPDATE marketing.workflow SET paused=$3 WHERE store_id=$1 AND id=$2 RETURNING paused',
    [storeId, id, paused]
  )
  if (!workflow) {
    throw notFound()
  }
  return workflow
}

export async function lockConfirmedContact(tx: PoolClient, storeId: string, contactId: string) {
  const [contact] = await rows<{ status: Contact['status'] }>(
    'SELECT status FROM marketing.contact WHERE store_id=$1 AND id=$2 FOR UPDATE',
    [storeId, contactId],
    tx
  )
  if (!contact) {
    throw notFound()
  }
  if (contact.status !== 'confirmed') {
    throw createError({ statusCode: 409, message: 'The contact must confirm marketing permission first' })
  }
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
export async function setMembership(storeId: string, segmentId: string, contactId: string, add: boolean) {
  return transaction(async (tx) => {
    if (
      !(await rows('SELECT id FROM marketing.segment WHERE store_id=$1 AND id=$2', [storeId, segmentId], tx)).length
    ) {
      throw notFound()
    }
    if (add) {
      await lockConfirmedContact(tx, storeId, contactId)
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
export async function queueWorkflowStep(tx: PoolClient, enrollmentId: string, step: number) {
  const result = await tx.query(
    `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,enrollment_id,step,copy,due_at)
     SELECT $2,e.store_id,e.contact_id,$3,'workflow',e.id,$4,v.steps->$4::integer->'copy',
            now() + make_interval(mins => (v.steps->$4::integer->>'waitMinutes')::integer)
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
export async function enroll(tx: PoolClient, storeId: string, contactId: string, workflowId: string) {
  const [enrollment] = await rows<{ id: string }>(
    `INSERT INTO marketing.enrollment(id,store_id,contact_id,workflow_id,revision)
     SELECT $4,store_id,$3,id,revision FROM marketing.workflow WHERE store_id=$1 AND id=$2
     ON CONFLICT(workflow_id,contact_id) DO NOTHING RETURNING id`,
    [storeId, workflowId, contactId, randomUUID()],
    tx
  )
  if (enrollment) {
    await queueWorkflowStep(tx, enrollment.id, 0)
  }
  return !!enrollment
}
export async function enrollManually(storeId: string, workflowId: string, contactId: string) {
  return transaction(async (tx) => {
    await lockConfirmedContact(tx, storeId, contactId)
    if (
      !(await rows('SELECT id FROM marketing.workflow WHERE store_id=$1 AND id=$2', [storeId, workflowId], tx)).length
    ) {
      throw notFound()
    }
    return { enrolled: await enroll(tx, storeId, contactId, workflowId) }
  })
}

export async function marketingRecipients(storeId: string, segmentId: string, tx?: PoolClient) {
  const [segment] = await rows<{ id: string; recipients: string[] }>(
    `SELECT s.id,ARRAY(
       SELECT c.id FROM marketing.membership m JOIN marketing.contact c ON c.id=m.contact_id
       WHERE m.segment_id=s.id AND c.status='confirmed' ORDER BY c.id
     ) AS recipients FROM marketing.segment s WHERE s.store_id=$1 AND s.id=$2`,
    [storeId, segmentId],
    tx
  )
  if (!segment) {
    throw notFound()
  }
  return segment.recipients
}

async function getBroadcastEmail(storeId: string, emailId: string, tx?: PoolClient) {
  const [email] = await rows<MarketingEmail>(
    'SELECT id,name,revision,copy FROM marketing.email_definition WHERE store_id=$1 AND id=$2',
    [storeId, emailId],
    tx
  )
  if (!email) {
    throw notFound()
  }
  return email
}

export async function previewBroadcast(storeId: string, input: BroadcastInput): Promise<BroadcastPreview> {
  const [email, recipients] = await Promise.all([
    getBroadcastEmail(storeId, input.emailId),
    marketingRecipients(storeId, input.segmentId)
  ])
  const messages: BroadcastPreview['messages'] = {}
  for (const language of ['en', 'nl'] as const) {
    if (email.copy[language].subject) {
      messages[language] = renderMarketingEmail(email.copy[language], email.copy.format)
    }
  }
  return { count: recipients.length, emailRevision: email.revision, messages }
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
    const email = await getBroadcastEmail(storeId, input.emailId, tx)
    if (email.revision !== input.expectedEmailRevision) {
      throw createError({ statusCode: 409, message: 'The email changed. Preview the send again.' })
    }
    const recipients = await marketingRecipients(storeId, input.segmentId, tx)
    if (recipients.length !== input.expectedCount) {
      throw createError({ statusCode: 409, message: 'The audience changed. Preview the send again.' })
    }
    await tx.query(
      'INSERT INTO marketing.broadcast(id,store_id,segment_id,name,copy,recipient_count) VALUES($1,$2,$3,$4,$5,$6)',
      [input.requestId, storeId, input.segmentId, input.name, email.copy, recipients.length]
    )
    await tx.query(
      `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,broadcast_id,copy)
       SELECT ids.id,$1,ids.contact,$2 || ':' || ids.contact,'broadcast',$2,$3
       FROM unnest($4::text[], $5::text[]) AS ids(id,contact)`,
      [storeId, input.requestId, email.copy, recipients.map(() => randomUUID()), recipients]
    )
    return { id: input.requestId, recipients: recipients.length }
  })
}
