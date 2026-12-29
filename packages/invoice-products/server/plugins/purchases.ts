import { getOrganizationInvoiceProfile } from '@nuxt-customer-portal/invoices/server/utils/invoice-repository'
import { registerSubscriptionExtension } from '@nuxt-customer-portal/products/server/utils/subscription-ledger'
import { subscriptionInvoice, subscriptionTotals } from '../utils/subscription-invoice'
import { registerOrderIntegration } from '@nuxt-customer-portal/products/server/utils/contracts'
import {
  assertCommerceInvoicesReady,
  createCommerceDocument
} from '@nuxt-customer-portal/invoices/server/utils/commerce'
import { getInvoiceEmailPreview, deliverInvoiceEmail } from '@nuxt-customer-portal/invoices/server/utils/invoice-email'
import { pool } from '@nuxt-customer-portal/core/server/utils/db'
import { getOrder } from '@nuxt-customer-portal/products/server/utils/orders'
import type { Order } from '@nuxt-customer-portal/products/shared/types'

const details = (order: Order, actorId: string) => ({
  deferred: order.snapshot.paymentMethod === 'invoice',
  reference: `products:${order.id}`,
  storeId: order.store_id,
  clientId: order.client_id!,
  actorId,
  title: `${order.snapshot.locale === 'nl' ? 'Aankoop' : 'Purchase'} ${order.booking_reference}`,
  currency: order.lines[0]!.snapshot.price.currency,
  net: order.net!,
  tax: order.tax!,
  total: order.total!,
  taxDetails: order.tax_details,
  recipientName:
    order.snapshot.billing.type === 'person' ? order.snapshot.billing.name : order.snapshot.billing.company,
  address: order.snapshot.billing.address,
  email: order.email,
  locale: order.snapshot.locale,
  paymentReference: order.payment_id!,
  lines: order.lines.map((line) => ({
    description: line.snapshot.title,
    quantity: line.quantity,
    net: line.net!,
    tax: line.tax!,
    taxDetails: line.tax_details
  }))
})
async function deliverOrderInvoice(order: Order, actorId: string) {
  if (!order.invoice_id || order.snapshot.paymentMethod === 'invoice') {
    return
  }
  await sendPaidInvoice(
    order.store_id,
    order.invoice_id,
    actorId,
    order.snapshot.locale,
    order.snapshot.storeMode === 'sandbox'
  )
}

async function sendPaidInvoice(
  storeId: string,
  invoiceId: string,
  actorId: string,
  locale: 'en' | 'nl',
  sandbox: boolean
) {
  const sent = await pool.query(
    "SELECT 1 FROM invoices.invoice_email_delivery WHERE invoice_id=$1 AND status='SENT' AND purpose='INVOICE'",
    [invoiceId]
  )
  if (sent.rowCount) {
    return
  }
  const preview = await getInvoiceEmailPreview(storeId, invoiceId)
  await deliverInvoiceEmail(
    storeId,
    actorId,
    invoiceId,
    {
      to: preview.to,
      cc: [],
      locale: locale,
      subject: sandbox ? `[TEST] ${preview.subject}` : preview.subject,
      body: preview.body
    },
    false
  )
}

export async function processInvoiceEmailJobs(limit = 20) {
  const claimed = await pool.query<{ order_id: string; actor_id: string; attempts: number }>(
    `UPDATE invoice_products.email_job j
     SET attempts=j.attempts+1,available_at=now()+interval '5 minutes'
     WHERE j.order_id IN (
       SELECT order_id FROM invoice_products.email_job
       WHERE completed_at IS NULL AND available_at<=now()
       ORDER BY available_at
       FOR UPDATE SKIP LOCKED
       LIMIT $1
     )
     RETURNING j.order_id,j.actor_id,j.attempts`,
    [limit]
  )
  let completed = 0,
    failed = 0
  for (const job of claimed.rows) {
    try {
      const order = await getOrder(job.order_id)
      if (!order) {
        throw new Error('Invoice order missing')
      }
      await deliverOrderInvoice(order, job.actor_id)
      await pool.query('UPDATE invoice_products.email_job SET completed_at=now(),error=NULL WHERE order_id=$1', [
        job.order_id
      ])
      completed++
    } catch (error) {
      failed++
      const message = error instanceof Error ? error.message : 'Invoice email failed'
      await pool.query(
        `UPDATE invoice_products.email_job
         SET error=$2,available_at=now()+($3::int*interval '1 second')
         WHERE order_id=$1`,
        [job.order_id, message, Math.min(3600, 30 * 2 ** Math.min(job.attempts, 7))]
      )
    }
  }
  return { completed, failed }
}
export default defineNitroPlugin(() => {
  registerSubscriptionExtension('invoice-products', {
    async changed({ previous, current, scope }) {
      const profile = current.billing?.portal
      if (!profile?.invoiceId || previous?.billing?.portal?.invoiceId === profile.invoiceId) {
        return
      }
      const {
        rows: [sender]
      } = await pool.query(
        'SELECT created_by_id FROM invoices.invoice WHERE id=$1 AND organization_id=$2 AND client_organization_id=$3',
        [profile.invoiceId, profile.storeId, scope.organizationId]
      )
      if (sender) {
        await sendPaidInvoice(
          profile.storeId,
          profile.invoiceId,
          sender.created_by_id,
          profile.locale,
          scope.mode === 'sandbox'
        )
      }
    }
  })
  registerOrderIntegration({
    subscriptionSender: getOrganizationInvoiceProfile,
    subscriptionInvoice,
    subscriptionTotals,
    assertReady: assertCommerceInvoicesReady,
    async paymentState(invoiceId, tx) {
      const {
        rows: [state]
      } = await (tx || pool).query<{ paid: number; total: number; status: string }>(
        `SELECT i.status,
        (SELECT COALESCE(sum(amount_minor),0)::int FROM invoices.invoice_payment WHERE invoice_id=i.id) AS paid,
        (SELECT COALESCE(sum(round(quantity_milli::numeric*unit_price_minor/1000)+COALESCE(exact_tax_minor,round(round(quantity_milli::numeric*unit_price_minor/1000)*vat_rate_basis_points/10000))),0)::int FROM invoices.invoice_line WHERE invoice_id=i.id) AS total
        FROM invoices.invoice i WHERE i.id=$1`,
        [invoiceId]
      )
      return {
        status: state?.status,
        paid: state?.paid || 0,
        outstanding: Math.max(0, (state?.total || 0) - (state?.paid || 0))
      }
    },
    async invoice(tx, order, actorId) {
      const id = await createCommerceDocument(tx, details(order, actorId))
      await tx.query(
        'INSERT INTO invoice_products.order_invoice(order_id,invoice_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [order.id, id]
      )
      if (order.snapshot.paymentMethod !== 'invoice') {
        await tx.query(
          `INSERT INTO invoice_products.email_job(order_id,actor_id,available_at)
         VALUES($1,$2,now()+interval '5 minutes')
         ON CONFLICT(order_id) DO NOTHING`,
          [order.id, actorId]
        )
      }
      return id
    },
    async refund(tx, order, actorId) {
      if (!order.refunded || !order.invoice_id) {
        return
      }
      const result = await tx.query<{ amount: number }>(
        'SELECT COALESCE(max(cumulative_amount),0) AS amount FROM invoice_products.refund_credit WHERE order_id=$1',
        [order.id]
      )
      const previous = result.rows[0]!.amount
      if (previous >= order.refunded) {
        return
      }
      const delta = order.refunded - previous
      const tax =
        Math.round((order.tax! * order.refunded) / order.total!) - Math.round((order.tax! * previous) / order.total!)
      const id = await createCommerceDocument(tx, {
        ...details(order, actorId),
        reference: `products:${order.id}:refund:${order.refunded}`,
        originalInvoiceId: order.invoice_id,
        net: -(delta - tax),
        tax: -tax,
        total: -delta,
        lines: [
          {
            description: order.lines.map((line) => line.snapshot.title).join(', '),
            quantity: 1,
            net: -(delta - tax),
            tax: -tax,
            taxDetails: order.tax_details
          }
        ]
      })
      await tx.query(
        'INSERT INTO invoice_products.refund_credit(order_id,cumulative_amount,invoice_id) VALUES($1,$2,$3)',
        [order.id, order.refunded, id]
      )
    },
    async notify(order, actorId) {
      if (!order.invoice_id || order.snapshot.paymentMethod === 'invoice') {
        return
      }
      try {
        await pool.query(
          `INSERT INTO invoice_products.email_job(order_id,actor_id,available_at)
           VALUES($1,$2,now()+interval '5 minutes')
           ON CONFLICT(order_id) DO NOTHING`,
          [order.id, actorId]
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`Invoice email scheduling failed: ${message}`, { cause: error })
      }
    }
  })
})
