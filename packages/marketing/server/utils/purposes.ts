import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type { Locale, Purpose } from '../../shared/types'
import type { PurposeInput } from '../../shared/validation'

export async function savePurpose(storeId: string, input: PurposeInput, id?: string) {
  if (input.invitationEmailId) {
    const [email] = await rows(
      "SELECT 1 FROM marketing.email_definition WHERE store_id=$1 AND id=$2 AND kind='topic-invitation'",
      [storeId, input.invitationEmailId]
    )
    if (!email) {
      throw createError({
        statusCode: 409,
        message: 'Choose a topic invitation email text',
        data: { code: 'INVALID_INVITATION_EMAIL' }
      })
    }
  }
  const emailId = input.invitationEmailId ?? null
  const color = input.color ?? null
  try {
    const [saved] = id
      ? await rows<Purpose>(
          `UPDATE marketing.purpose SET name=$3,label=$4,
             invitation_email_id=CASE WHEN $6 THEN $5 ELSE invitation_email_id END,
             color=CASE WHEN $8 THEN $7 ELSE color END
           WHERE store_id=$1 AND id=$2 RETURNING id,name,label,color,invitation_email_id AS "invitationEmailId"`,
          [
            storeId,
            id,
            input.name,
            input.label,
            emailId,
            input.invitationEmailId !== undefined,
            color,
            input.color !== undefined
          ]
        )
      : await rows<Purpose>(
          `INSERT INTO marketing.purpose(id,store_id,name,label,color,invitation_email_id) VALUES($1,$2,$3,$4,$5,$6)
           RETURNING id,name,label,color,invitation_email_id AS "invitationEmailId"`,
          [randomUUID(), storeId, input.name, input.label, color, emailId]
        )
    if (!saved) {
      throw createError({ statusCode: 404, message: 'Consent purpose not found' })
    }
    return saved
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({
        statusCode: 409,
        message: 'This purpose name is already in use',
        data: { code: 'DUPLICATE_PURPOSE' }
      })
    }
    throw error
  }
}

export async function requirePurpose(storeId: string, purposeId: string, tx?: PoolClient) {
  const [purpose] = await rows<Purpose>(
    'SELECT id,name,label,color,invitation_email_id AS "invitationEmailId" FROM marketing.purpose WHERE store_id=$1 AND id=$2',
    [storeId, purposeId],
    tx
  )
  if (!purpose) {
    throw createError({ statusCode: 404, message: 'Consent purpose not found' })
  }
  return purpose
}

export function purposeLabel(labels: Purpose['label'], locale: Locale) {
  return labels[locale] || labels[locale === 'en' ? 'nl' : 'en']
}

export async function hasPurposePermission(
  tx: PoolClient,
  storeId: string,
  contactId: string,
  purposeId: string | null,
  deliveryId?: string
) {
  if (!purposeId) {
    return false
  }
  const [permission] = await rows(
    `SELECT 1 FROM marketing.permission
     WHERE store_id=$1 AND contact_id=$2 AND purpose_id=$3 AND granted_at IS NOT NULL AND (withdrawn_at IS NULL OR granted_at>withdrawn_at)
       AND ($4::text IS NULL OR granted_at<=(SELECT created_at FROM marketing.delivery WHERE id=$4))`,
    [storeId, contactId, purposeId, deliveryId ?? null],
    tx
  )
  return !!permission
}

export function checkoutPurposeLabels(storeId: string, ids: string[], tx?: PoolClient) {
  return ids.length
    ? rows<Pick<Purpose, 'id' | 'label'>>(
        'SELECT id,label FROM marketing.purpose WHERE store_id=$1 AND id=ANY($2::text[])',
        [storeId, ids],
        tx
      )
    : Promise.resolve([])
}
