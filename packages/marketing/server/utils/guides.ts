import { fileLinks, selectedFiles } from './files'
import { createError } from 'h3'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingEmailSchema, type LiveSignupSubmission } from '../../shared/validation'
import type { Guide, GuideInput, GuideMessage } from '../../shared/workspace'
import { createTopicInvitation } from './topic-invitations'
import { requirePurpose, purposeLabel } from './purposes'
import type { PublicSignupForm } from '../../shared/types'

const columns = `f.id,f.name,f.slug,f.copy,f.published,f.revision,f.guide,
 (SELECT count(*)::int FROM marketing.delivery d WHERE d.store_id=f.store_id AND d.guide_form_id=f.id) AS requests`
type GuideRow = Pick<Guide, 'id' | 'name' | 'slug' | 'copy' | 'published' | 'revision' | 'requests'> & {
  guide: Pick<Guide, 'message' | 'fileIds' | 'newsletterId' | 'askPhone'>
}
export async function listGuides(storeId: string) {
  const result = await rows<GuideRow>(
    `SELECT ${columns} FROM marketing.signup_form f WHERE f.store_id=$1 AND f.guide IS NOT NULL ORDER BY lower(f.name),f.id`,
    [storeId]
  )
  return result.map(({ guide, ...row }) => ({ ...row, ...guide }))
}
export async function saveGuide(storeId: string, input: GuideInput, id?: string, revision?: number) {
  const { name, copy, published, newsletterId, askPhone, message, fileIds } = input
  const guide = { newsletterId, askPhone, message, fileIds }
  parseInput(marketingEmailSchema, { name, copy: guide.message, kind: 'marketing' })
  return transaction(async (tx) => {
    await selectedFiles(storeId, guide.fileIds, tx)
    if (guide.newsletterId) {
      await requirePurpose(storeId, guide.newsletterId, tx)
    }
    if (id) {
      const [record] = await rows<{ id: string }>(
        `UPDATE marketing.signup_form SET name=$3,copy=$4,guide=$5,published=$6,revision=revision+1 WHERE store_id=$1 AND id=$2 AND guide IS NOT NULL AND revision=$7 RETURNING id`,
        [storeId, id, name, copy, guide, published, revision],
        tx
      )
      if (!record) {
        throw createError({ statusCode: 409 })
      }
      return record
    }
    const key = randomUUID()
    const slug =
      (name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 70)
        .replace(/^-|-$/g, '') || 'guide') +
      '-' +
      key.slice(0, 8)
    await tx.query(
      'INSERT INTO marketing.signup_form(id,store_id,name,slug,copy,guide,published) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [key, storeId, name, slug, copy, guide, published]
    )
    return { id: key }
  })
}
export async function queueGuide(
  tx: PoolClient,
  form: { id: string; store_id: string; guide: GuideRow['guide'] },
  copy: PublicSignupForm,
  contactId: string,
  input: LiveSignupSubmission
) {
  const requestId = input.requestId
  if (!requestId) {
    throw createError({ statusCode: 400 })
  }
  const key = `guide:${form.id}:${contactId}:${requestId}`
  const [existing] = await rows('SELECT 1 FROM marketing.delivery WHERE dedupe_key=$1', [key], tx)
  if (existing) {
    return
  }
  let invitation: string | null = null
  const purposeId = form.guide.newsletterId
  if (input.newsletter && purposeId) {
    const purpose = await requirePurpose(form.store_id, purposeId, tx)
    const label = purposeLabel(purpose.label, copy.locale)
    if (input.consentLabels?.[purposeId] !== label) {
      throw createError({ statusCode: 409, data: { code: 'SIGNUP_FORM_CHANGED' } })
    }
    const [granted] = await rows(
      'SELECT 1 FROM marketing.permission WHERE store_id=$1 AND contact_id=$2 AND purpose_id=$3 AND granted_at IS NOT NULL AND (withdrawn_at IS NULL OR withdrawn_at<granted_at)',
      [form.store_id, contactId, purposeId],
      tx
    )
    if (!granted) {
      const wording = copy.locale === 'nl' ? `Ik schrijf me ook in voor ${label}.` : `Also subscribe me to ${label}.`
      const flows = await rows<{ id: string }>(
        `SELECT w.id FROM marketing.signup_workflow_trigger t JOIN marketing.workflow w ON w.id=t.workflow_id AND w.store_id=t.store_id JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision WHERE t.store_id=$1 AND t.form_id=$2 AND v.purpose_id=$3 AND t.condition IS NULL AND w.archived_at IS NULL`,
        [form.store_id, form.id, purposeId],
        tx
      )
      invitation = await createTopicInvitation(tx, {
        storeId: form.store_id,
        contactId,
        purposeId,
        label,
        locale: copy.locale,
        signup: { formId: form.id, workflowIds: flows.map((w) => w.id), wording, answers: [] }
      })
    }
  }
  const message: GuideMessage = {
    files: await fileLinks(form.store_id, form.guide.fileIds, tx),
    locale: copy.locale,
    ...form.guide.message[copy.locale],
    firstName: input.firstName ?? ''
  }
  await tx.query(
    `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,guide_form_id,guide_message,topic_invitation_id) VALUES($1,$2,$3,$4,'guide',$5,$6,$7)`,
    [randomUUID(), form.store_id, contactId, key, form.id, message, invitation]
  )
}
