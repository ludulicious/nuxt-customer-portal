import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { OrderSnapshot } from '@nuxt-customer-portal/products/shared/types'
import { checkoutConsents } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type { Contact, EmailPreferences, Purpose } from '../../shared/types'
import { addMembership, enroll } from './repository'
import { purposeLabel } from './purposes'
import { recordConsentEvent, stopContact, type OptOutMethod } from './consent-history'

interface ContactRow {
  id: string
  locale: Contact['locale']
  store_id: string
  status: Contact['status']
  confirmation_token: string | null
  confirmation_expires_at: Date | null
  withdrawn_at: Date | null
}
interface OrderSource {
  id: string
  store_id: string
  email: string
  snapshot: OrderSnapshot
}
const confirmLifetime = 2 * 24 * 60 * 60 * 1000

export async function applyGrantedSources(tx: PoolClient, contact: Pick<ContactRow, 'id' | 'store_id'>) {
  const sources = await rows<{
    order_id: string
    question_id: string
    purpose_id: string
    segment_id: string | null
    workflow_ids: string[]
  }>(
    `SELECT s.order_id,s.question_id,s.purpose_id,s.segment_id,s.workflow_ids
     FROM marketing.source s JOIN marketing.permission p
       ON p.store_id=s.store_id AND p.contact_id=s.contact_id AND p.purpose_id=s.purpose_id
     WHERE s.contact_id=$1 AND NOT s.processed AND p.granted_at IS NOT NULL AND (p.withdrawn_at IS NULL OR p.granted_at>p.withdrawn_at)
     ORDER BY s.consent_at,s.order_id,s.question_id`,
    [contact.id],
    tx
  )
  for (const source of sources) {
    if (source.segment_id) {
      await addMembership(tx, contact.store_id, contact.id, source.segment_id)
    }
    for (const workflowId of source.workflow_ids) {
      await enroll(tx, contact.store_id, contact.id, workflowId, source.purpose_id)
    }
    await tx.query(
      'UPDATE marketing.source SET processed=true,confirmed_at=now() WHERE order_id=$1 AND question_id=$2',
      [source.order_id, source.question_id]
    )
  }
}

async function pendingPurposes(tx: PoolClient, contactId: string, locale: Contact['locale']) {
  const topics = await rows<Pick<Purpose, 'id' | 'label'> & { purpose_label: string | null }>(
    `SELECT p.id,p.label,signup.purpose_label FROM marketing.purpose p
     JOIN LATERAL (
       SELECT s.purpose_label FROM marketing.source s
       WHERE s.store_id=p.store_id AND s.purpose_id=p.id AND s.contact_id=$1 AND NOT s.processed
       ORDER BY s.consent_at DESC,s.order_id,s.question_id LIMIT 1
     ) signup ON true
     ORDER BY lower(p.name),p.id`,
    [contactId],
    tx
  )
  return topics.map((topic) => ({ id: topic.id, label: topic.purpose_label ?? purposeLabel(topic.label, locale) }))
}

export async function ingestOrder(order: OrderSource, at = new Date()) {
  const form = order.snapshot.checkoutForm
  const consents = checkoutConsents(form)
  if (!form || !consents.length || order.snapshot.storeMode !== 'live' || order.snapshot.planningChangeAppointmentId) {
    return
  }
  await transaction(async (tx) => {
    const email = order.email.trim().toLowerCase()
    await tx.query(
      `INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token) VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT(store_id,email) DO NOTHING`,
      [randomUUID(), order.store_id, email, order.snapshot.billing.name, order.snapshot.locale, randomUUID()]
    )
    const [contact] = await rows<ContactRow>(
      'SELECT * FROM marketing.contact WHERE store_id=$1 AND email=$2 FOR UPDATE',
      [order.store_id, email],
      tx
    )
    const previous = await pendingPurposes(tx, contact!.id, contact!.locale)
    let hasNewConsent = false
    for (const consent of consents) {
      const result = await tx.query<{ processed: boolean }>(
        `INSERT INTO marketing.source
          (order_id,question_id,store_id,contact_id,wording,locale,form_revision,consent_at,processed,segment_id,workflow_ids,purpose_id,purpose_label)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,
           ($9 OR p.id IS NULL OR COALESCE($8::timestamptz<=g.withdrawn_at,false)),$10,$11,p.id,$13
         FROM (SELECT 1) x LEFT JOIN marketing.purpose p ON p.store_id=$3 AND p.id=$12
         LEFT JOIN marketing.permission g ON g.store_id=$3 AND g.contact_id=$4 AND g.purpose_id=p.id
         ON CONFLICT(order_id,question_id) DO NOTHING RETURNING processed`,
        [
          order.id,
          consent.questionId,
          order.store_id,
          contact!.id,
          consent.wording,
          order.snapshot.locale,
          form.revision,
          consent.at,
          contact!.status === 'suppressed' ||
            (!!contact!.withdrawn_at && Date.parse(consent.at) <= contact!.withdrawn_at.getTime()),
          consent.segmentId,
          consent.workflowIds,
          consent.purposeId ?? null,
          consent.purposeLabel ?? null
        ]
      )
      hasNewConsent ||= result.rows[0]?.processed === false
    }
    if (!hasNewConsent) {
      return
    }
    await applyGrantedSources(tx, contact!)
    const pending = await pendingPurposes(tx, contact!.id, contact!.locale)
    if (!pending.length) {
      return
    }
    const added = pending.some((topic) => !previous.some((item) => item.id === topic.id && item.label === topic.label))
    if (!added && contact!.confirmation_expires_at && contact!.confirmation_expires_at > at) {
      return
    }
    const token = randomUUID()
    const expiry = new Date(at.getTime() + confirmLifetime)
    await tx.query(
      `UPDATE marketing.contact SET status=CASE WHEN status='confirmed' THEN status ELSE 'pending' END,
         confirmation_token=$2,confirmation_expires_at=$3,locale=$4 WHERE id=$1`,
      [contact!.id, token, expiry, order.snapshot.locale]
    )
    await tx.query(
      `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,confirmation_token)
       VALUES($1,$2,$3,$4,'confirmation',$5)`,
      [randomUUID(), order.store_id, contact!.id, `confirmation:${token}`, token]
    )
  })
}

export async function collectCompletedOrderConsents(storeId: string) {
  const orders = await rows<OrderSource>(
    `SELECT o.id,o.store_id,o.email,o.snapshot FROM products.orders o
     WHERE o.store_id=$1 AND o.status IN ('paid','accepted') AND o.snapshot->>'storeMode'='live'
       AND o.snapshot->'checkoutForm' ? 'consent' AND o.snapshot->>'planningChangeAppointmentId' IS NULL
       AND NOT EXISTS(SELECT 1 FROM marketing.source s WHERE s.order_id=o.id)
     ORDER BY o.created_at,o.id LIMIT 100`,
    [storeId]
  )
  for (const order of orders) {
    await ingestOrder(order)
  }
  return orders.length
}

async function confirmationContact(tx: PoolClient, token: string) {
  const [contact] = await rows<ContactRow>(
    `SELECT * FROM marketing.contact
     WHERE confirmation_token=$1 AND confirmation_expires_at>now() AND status IN ('pending','confirmed') FOR UPDATE`,
    [token],
    tx
  )
  return contact
}

export async function readPreferences(token: string, confirmation: boolean): Promise<EmailPreferences | null> {
  return transaction(async (tx) => {
    const contact = confirmation ? await confirmationContact(tx, token) : await unsubscribeContactRow(tx, token)
    if (!contact) {
      return null
    }
    if (confirmation) {
      return { topics: await pendingPurposes(tx, contact.id, contact.locale) }
    }
    const topics = await rows<Pick<Purpose, 'id' | 'label'>>(
      `SELECT p.id,p.label FROM marketing.permission g JOIN marketing.purpose p ON p.id=g.purpose_id
           WHERE g.store_id=$1 AND g.contact_id=$2 AND g.granted_at IS NOT NULL AND (g.withdrawn_at IS NULL OR g.granted_at>g.withdrawn_at)
           ORDER BY lower(p.name),p.id`,
      [contact.store_id, contact.id],
      tx
    )
    return { topics: topics.map(({ id, label }) => ({ id, label: purposeLabel(label, contact.locale) })) }
  })
}

export async function confirmContact(token: string) {
  return transaction(async (tx) => {
    const contact = await confirmationContact(tx, token)
    if (!contact || !(await pendingPurposes(tx, contact.id, contact.locale)).length) {
      return { success: false }
    }
    await tx.query(
      `WITH grants AS (
       INSERT INTO marketing.permission(store_id,contact_id,purpose_id,granted_at)
       SELECT store_id,contact_id,purpose_id,statement_timestamp() FROM marketing.source
       WHERE contact_id=$1 AND NOT processed AND purpose_id IS NOT NULL
       GROUP BY store_id,contact_id,purpose_id
       ON CONFLICT (contact_id,purpose_id) DO UPDATE SET granted_at=EXCLUDED.granted_at
       RETURNING store_id,contact_id,purpose_id,granted_at
       )
       INSERT INTO marketing.consent_event(store_id,contact_id,kind,method,topic_label,occurred_at)
       SELECT g.store_id,g.contact_id,'confirmed','checkout',p.name,g.granted_at
       FROM grants g JOIN marketing.purpose p ON p.store_id=g.store_id AND p.id=g.purpose_id`,
      [contact.id]
    )
    await tx.query(
      "UPDATE marketing.contact SET status='confirmed',confirmed_at=now(),confirmation_token=NULL,confirmation_expires_at=NULL WHERE id=$1",
      [contact.id]
    )
    await applyGrantedSources(tx, contact)
    return { success: true }
  })
}

async function unsubscribeContactRow(tx: PoolClient, token: string) {
  const [contact] = await rows<ContactRow>(
    'SELECT * FROM marketing.contact WHERE unsubscribe_token=$1 FOR UPDATE',
    [token],
    tx
  )
  return contact
}

export async function unsubscribeContact(token: string, method: OptOutMethod = 'unsubscribe-page') {
  return transaction(async (tx) => {
    const contact = await unsubscribeContactRow(tx, token)
    if (contact) {
      await stopContact(tx, contact.id, 'unsubscribed', method)
    }
    return { success: !!contact }
  })
}

export async function unsubscribePurpose(token: string, purposeId: string) {
  return transaction(async (tx) => {
    const contact = await unsubscribeContactRow(tx, token)
    if (!contact) {
      return { success: false }
    }
    const [permission] = await rows<{ withdrawn: boolean; name: string }>(
      `SELECT p.withdrawn_at IS NOT NULL AND (p.granted_at IS NULL OR p.granted_at<=p.withdrawn_at) AS withdrawn,t.name
       FROM marketing.permission p JOIN marketing.purpose t ON t.store_id=p.store_id AND t.id=p.purpose_id
       WHERE p.store_id=$1 AND p.contact_id=$2 AND p.purpose_id=$3`,
      [contact.store_id, contact.id, purposeId],
      tx
    )
    if (!permission || permission.withdrawn) {
      return { success: !!permission }
    }
    const { rows: updated } = await tx.query<{ withdrawn_at: Date }>(
      `UPDATE marketing.permission SET withdrawn_at=clock_timestamp()
       WHERE store_id=$1 AND contact_id=$2 AND purpose_id=$3 RETURNING withdrawn_at`,
      [contact.store_id, contact.id, purposeId]
    )
    await recordConsentEvent(tx, {
      storeId: contact.store_id,
      contactId: contact.id,
      kind: 'withdrawn',
      method: 'preferences',
      topic: permission.name,
      at: updated[0]?.withdrawn_at
    })
    await tx.query(
      `UPDATE marketing.enrollment e SET state='stopped' FROM marketing.workflow_version v
       WHERE e.contact_id=$1 AND e.state='active' AND v.workflow_id=e.workflow_id AND v.revision=e.revision AND v.purpose_id=$2`,
      [contact.id, purposeId]
    )
    await tx.query(
      'UPDATE marketing.source SET processed=true WHERE contact_id=$1 AND purpose_id=$2 AND NOT processed',
      [contact.id, purposeId]
    )
    await tx.query(
      `UPDATE marketing.contact c SET status=CASE WHEN c.confirmation_token IS NULL THEN 'none' ELSE 'pending' END
       WHERE c.id=$1 AND c.status='confirmed'
         AND NOT EXISTS(SELECT 1 FROM marketing.permission g WHERE g.contact_id=c.id AND g.granted_at IS NOT NULL AND (g.withdrawn_at IS NULL OR g.granted_at>g.withdrawn_at))`,
      [contact.id]
    )
    return { success: true }
  })
}
