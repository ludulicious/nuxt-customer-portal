import type { PoolClient } from 'pg'
import type { ConsentHistoryEntry } from '../../shared/types'

type ConsentMethod = ConsentHistoryEntry['method']
export type OptOutMethod = 'unsubscribe-page' | 'email-client' | 'preferences'

export async function recordConsentEvent(
  tx: PoolClient,
  event: {
    storeId: string
    contactId: string
    kind: 'confirmed' | 'withdrawn' | 'suppressed'
    method: ConsentMethod
    topic?: string | null
    actorId?: string
    at?: Date
  }
) {
  await tx.query(
    `INSERT INTO marketing.consent_event(store_id,contact_id,kind,method,topic_label,actor_id,occurred_at)
     VALUES($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz,statement_timestamp()))`,
    [
      event.storeId,
      event.contactId,
      event.kind,
      event.method,
      event.topic ?? null,
      event.actorId ?? null,
      event.at ?? null
    ]
  )
}

export async function stopContact(
  tx: PoolClient,
  contactId: string,
  status: 'unsubscribed' | 'suppressed',
  method: OptOutMethod | 'admin' | 'bounce' | 'complaint' | 'provider',
  actorId?: string
) {
  const { rows: changed } = await tx.query<{ store_id: string; withdrawn_at: Date }>(
    `UPDATE marketing.contact SET status=$2,withdrawn_at=clock_timestamp(),confirmation_token=NULL,confirmation_expires_at=NULL
     WHERE id=$1 AND status<>'suppressed' AND (status<>'unsubscribed' OR $2='suppressed')
     RETURNING store_id,withdrawn_at`,
    [contactId, status]
  )
  if (changed[0]) {
    await recordConsentEvent(tx, {
      storeId: changed[0].store_id,
      contactId,
      kind: status === 'suppressed' ? 'suppressed' : 'withdrawn',
      method,
      actorId,
      at: changed[0].withdrawn_at
    })
  }
  await tx.query(
    'UPDATE marketing.permission SET withdrawn_at=clock_timestamp() WHERE contact_id=$1 AND granted_at IS NOT NULL AND (withdrawn_at IS NULL OR granted_at>withdrawn_at)',
    [contactId]
  )
  await tx.query("UPDATE marketing.enrollment SET state='stopped' WHERE contact_id=$1 AND state='active'", [contactId])
  await tx.query('UPDATE marketing.source SET processed=true WHERE contact_id=$1 AND NOT processed', [contactId])
  await tx.query(
    'UPDATE marketing.topic_invitation SET revoked_at=now() WHERE contact_id=$1 AND confirmed_at IS NULL AND revoked_at IS NULL',
    [contactId]
  )
}
