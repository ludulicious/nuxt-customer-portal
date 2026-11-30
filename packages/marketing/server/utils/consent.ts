import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { OrderSnapshot } from '@nuxt-customer-portal/products/shared/types'
import { checkoutConsents } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type { Contact } from '../../shared/types'
import { addMembership, enroll } from './repository'

interface ContactRow {
  id: string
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

async function applySources(tx: PoolClient, contact: ContactRow) {
  const sources = await rows<{ segment_id: string | null; workflow_ids: string[] }>(
    'SELECT segment_id,workflow_ids FROM marketing.source WHERE contact_id=$1 AND NOT processed ORDER BY consent_at,order_id,question_id',
    [contact.id],
    tx
  )
  for (const source of sources) {
    if (source.segment_id) {
      await addMembership(tx, contact.store_id, contact.id, source.segment_id)
    }
    for (const workflowId of source.workflow_ids) {
      await enroll(tx, contact.store_id, contact.id, workflowId)
    }
  }
  await tx.query(
    'UPDATE marketing.source SET processed=true,confirmed_at=now() WHERE contact_id=$1 AND NOT processed',
    [contact.id]
  )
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
    let hasNewConsent = false
    for (const consent of consents) {
      const blocked =
        contact!.status === 'suppressed' ||
        (!!contact!.withdrawn_at && Date.parse(consent.at) <= contact!.withdrawn_at.getTime())
      const inserted = await tx.query(
        `INSERT INTO marketing.source(order_id,question_id,store_id,contact_id,wording,locale,form_revision,consent_at,processed,segment_id,workflow_ids)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(order_id,question_id) DO NOTHING`,
        [
          order.id,
          consent.questionId,
          order.store_id,
          contact!.id,
          consent.wording,
          order.snapshot.locale,
          form.revision,
          consent.at,
          blocked,
          consent.segmentId,
          consent.workflowIds
        ]
      )
      hasNewConsent ||= !blocked && !!inserted.rowCount
    }
    if (!hasNewConsent) {
      return
    }
    if (contact!.status === 'confirmed') {
      await applySources(tx, contact!)
      return
    }
    if (contact!.confirmation_token && contact!.confirmation_expires_at && contact!.confirmation_expires_at > at) {
      return
    }
    const token = randomUUID()
    const expiry = new Date(at.getTime() + confirmLifetime)
    await tx.query(
      "UPDATE marketing.contact SET status='pending',confirmation_token=$2,confirmation_expires_at=$3,locale=$4 WHERE id=$1",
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

export async function confirmContact(token: string) {
  return transaction(async (tx) => {
    const [contact] = await rows<ContactRow>(
      "SELECT * FROM marketing.contact WHERE confirmation_token=$1 AND confirmation_expires_at>now() AND status='pending' FOR UPDATE",
      [token],
      tx
    )
    if (!contact) {
      return { success: false }
    }
    await tx.query(
      "UPDATE marketing.contact SET status='confirmed',confirmed_at=now(),confirmation_token=NULL,confirmation_expires_at=NULL WHERE id=$1",
      [contact.id]
    )
    await applySources(tx, contact)
    return { success: true }
  })
}

export async function stopContact(tx: PoolClient, contactId: string, status: 'unsubscribed' | 'suppressed') {
  await tx.query(
    `UPDATE marketing.contact SET status=$2,withdrawn_at=now(),confirmation_token=NULL,confirmation_expires_at=NULL
     WHERE id=$1 AND status<>'suppressed' AND (status<>'unsubscribed' OR $2='suppressed')`,
    [contactId, status]
  )
  await tx.query("UPDATE marketing.enrollment SET state='stopped' WHERE contact_id=$1 AND state='active'", [contactId])
  await tx.query('UPDATE marketing.source SET processed=true WHERE contact_id=$1 AND NOT processed', [contactId])
}
export async function unsubscribeContact(token: string) {
  return transaction(async (tx) => {
    const [contact] = await rows<{ id: string }>(
      'SELECT id FROM marketing.contact WHERE unsubscribe_token=$1 FOR UPDATE',
      [token],
      tx
    )
    if (contact) {
      await stopContact(tx, contact.id, 'unsubscribed')
    }
    return { success: !!contact }
  })
}
