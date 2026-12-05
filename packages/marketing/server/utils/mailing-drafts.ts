import { createError } from 'h3'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { PoolClient } from 'pg'
import type { MailingDraft, MailingContent } from '../../shared/workspace'

const columns = 'id,content,revision,updated_at AS "updatedAt"'
export const mailingDrafts = (storeId: string) =>
  rows<MailingDraft>(`SELECT ${columns} FROM marketing.mailing_draft WHERE store_id=$1 ORDER BY updated_at DESC,id`, [
    storeId
  ])
export async function mailingDraft(storeId: string, id: string, tx?: PoolClient) {
  const [record] = await rows<MailingDraft>(
    `SELECT ${columns} FROM marketing.mailing_draft WHERE store_id=$1 AND id=$2 ${tx ? 'FOR UPDATE' : ''}`,
    [storeId, id],
    tx
  )
  if (!record) {
    throw createError({ statusCode: 404 })
  }
  return record
}
export function saveMailingDraft(storeId: string, id: string, content: MailingContent, revision: number) {
  return transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`marketing-broadcast:${id}`])
    const [existing] = await rows('SELECT 1 FROM marketing.broadcast WHERE id=$1 AND store_id=$2', [id, storeId], tx)
    if (existing) {
      throw createError({ statusCode: 409 })
    }
    const [result] =
      revision === 0
        ? await rows<MailingDraft>(
            `INSERT INTO marketing.mailing_draft(id,store_id,content) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING ${columns}`,
            [id, storeId, content],
            tx
          )
        : await rows<MailingDraft>(
            `UPDATE marketing.mailing_draft SET content=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND store_id=$2 AND revision=$4 RETURNING ${columns}`,
            [id, storeId, content, revision],
            tx
          )
    if (!result) {
      throw createError({ statusCode: 409 })
    }
    return result
  })
}
