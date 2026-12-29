import { collectPayment, creditPayment, startPayment } from './subscription-payments'
import type { CheckoutBuyer } from './subscription-customer'
import Stripe from 'stripe'
import { createError } from 'h3'
import type { Store } from './access'
import { resolveStripeConfiguration } from './stripe-configuration'
import { rows } from './database'
import { system, projection, conflict, changeSubscription } from './subscription-ledger'
import type { Agreement, Subscription } from '../../shared/agreement'

export const stripeId = (value: string | { id?: string } | null | undefined) =>
  typeof value === 'string' ? value : value?.id
export async function billingClient(mode: Store['mode']) {
  const { secretKey, webhookSecret } = await resolveStripeConfiguration()
  if (!webhookSecret || !secretKey.startsWith(mode === 'live' ? 'sk_live_' : 'sk_test_')) {
    throw createError({ statusCode: 503, message: 'Stripe mode or webhook unavailable' })
  }
  return new Stripe(secretKey, { timeout: 10000, maxNetworkRetries: 1 })
}
export async function createBillingCheckout(
  data: Agreement,
  store: Store,
  id: string,
  key: string,
  buyer: CheckoutBuyer,
  agreedTotal: number
) {
  const stripe = await billingClient(store.mode)
  const t = data.terms
  if (!store.online_payment || t.interval === 'free') {
    conflict()
  }
  return startPayment(stripe, data, store, id, key, buyer, agreedTotal)
}
export async function reconcileBilling(record: Subscription, provider?: Stripe) {
  const { organizationId, mode, family } = record
  try {
    const stripe = provider ?? (await billingClient(mode))
    const updated = await changeSubscription(
      { organizationId, mode, family },
      system,
      'Portal payment',
      async (current, tx) => {
        if (!current || current.id !== record.id) {
          return null
        }
        const billing = current.data.billing
        if (!billing?.portal || billing.checkout !== record.data.billing?.checkout) {
          return null
        }
        return collectPayment(stripe, tx, current)
      },
      {},
      false
    )
    if (updated?.data.billing?.portal?.intent && !record.data.billing?.portal?.intent) {
      await reconcileBilling(updated, stripe)
      return
    }
    await rows(
      "UPDATE products.subscription SET checked_at=now(),billing_error=NULL WHERE id=$1 AND data->'billing'->>'checkout'=$2",
      [record.id, record.data.billing?.checkout]
    )
  } catch (error) {
    await rows(
      "UPDATE products.subscription SET checked_at=now(),billing_error='reconciliation' WHERE id=$1 AND data->'billing'->>'checkout'=$2",
      [record.id, record.data.billing?.checkout]
    )
    throw error
  }
}
export async function billingEvent(event: Stripe.Event) {
  const object = event.data.object
  const eventMode = event.livemode ? 'live' : 'sandbox'
  if ((object.object === 'checkout.session' || object.object === 'payment_intent') && object.metadata?.portalPayment) {
    const [record] = await rows<Subscription>(
      `SELECT ${projection} FROM products.subscription WHERE id=$1 AND mode=$2`,
      [object.metadata.portalPayment, eventMode]
    )
    const b = record?.data.billing
    if (
      record &&
      b?.portal &&
      (object.object === 'checkout.session'
        ? b.setup === object.id || (record.data.status === 'pending' && b.checkout === object.id)
        : b.portal.intent === object.id && object.status !== 'requires_confirmation')
    ) {
      await reconcileBilling(record)
    }
    return true
  }
  if (object.object === 'charge' && event.type === 'charge.refunded') {
    const intent = stripeId(object.payment_intent)
    if (intent) {
      const [match] = await rows<{ id: string }>(`SELECT id FROM products.orders WHERE payment_id=$1`, [intent])
      if (match) {
        return false
      }
      if (await creditPayment(await billingClient(eventMode), intent, eventMode)) {
        return true
      }
      // A refund can arrive before the first payment has been booked.
      // Keep that event retryable until the portal has its invoice.
      if (object.metadata?.portalPayment) {
        throw new Error('Subscription payment has not been recorded yet')
      }
    }
  }
  return false
}
export async function retryBilling(provider?: Stripe) {
  const due = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE data->'billing'->'portal' IS NOT NULL
      AND (checked_at IS NULL OR checked_at<now()-interval '30 seconds') AND (
        data->>'status'='pending' OR data->'billing'->>'setup' IS NOT NULL
        OR (data->>'status' IN ('active','trialing') AND data->>'end'<=$1)
        OR (data->>'status'='past_due' AND (
          data->>'graceEnd'<=$1 OR data#>>'{billing,portal,recovery,nextAttempt}'<=$1
          OR data#>>'{billing,portal,intent}' IS NOT NULL
        ))
        OR (data->>'status'<>'past_due' AND data->'scheduled'->>'at'<=$1)
    ) ORDER BY checked_at NULLS FIRST LIMIT 20`,
    [new Date().toISOString()]
  )
  for (const item of due) {
    try {
      await reconcileBilling(item, provider)
    } catch {
      console.error('Billing reconciliation failed', item.id)
    }
  }
}
export function updateBilling(current: Subscription, next: Agreement) {
  if (current.data.billing?.portal) {
    if (current.data.billing.portal.intent || current.data.billing.portal.action || current.data.upgrade) {
      conflict('Payment in progress')
    }
    if (next.status === 'cancelled') {
      delete next.billing
    }
    if (
      next.scheduled?.terms &&
      next.scheduled.terms.interval !== 'free' &&
      next.scheduled.terms.currency !== current.data.terms.currency
    ) {
      conflict()
    }
  }
}
