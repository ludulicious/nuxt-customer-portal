import { collectPayment, creditPayment, startPayment } from './subscription-payments'
import type { CheckoutBuyer } from './subscription-customer'
import Stripe from 'stripe'
import type { PoolClient } from 'pg'
import { createError } from 'h3'
import type { Store } from './access'
import { resolveStripeConfiguration } from './stripe-configuration'
import { rows, transaction } from './database'
import { system, projection, conflict, changeSubscription } from './subscription-ledger'
import { matchesPrice, settlement, type BillingInvoice } from '../../shared/subscription-billing'
import {
  applyBoundary,
  freeAgreement,
  type Agreement,
  type Subscription,
  type Scope,
  type Terms
} from '../../shared/agreement'

const iso = (seconds: number) => new Date(seconds * 1000).toISOString()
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
async function invoiceRecord(stripe: Stripe, tx: PoolClient, id: string, remote: string, invoice: Stripe.Invoice) {
  if (!invoice.id || invoice.status === 'draft') {
    return
  }
  if (stripeId(invoice.parent?.subscription_details?.subscription) !== remote) {
    conflict('Invoice does not belong to this subscription')
  }
  let refunded = 0
  for (const payment of invoice.payments?.data ?? []) {
    const intent = stripeId(payment.payment.payment_intent)
    const charge = intent
      ? stripeId((await stripe.paymentIntents.retrieve(intent)).latest_charge)
      : stripeId(payment.payment.charge)
    if (charge) {
      refunded += (await stripe.charges.retrieve(charge)).amount_refunded
    }
  }
  const record: BillingInvoice = {
    id: invoice.id,
    number: invoice.number || invoice.id,
    date: iso(invoice.created),
    currency: invoice.currency.toUpperCase(),
    total: invoice.total,
    tax: invoice.total_taxes?.reduce((sum, t) => sum + t.amount, 0) ?? 0,
    paid: invoice.amount_paid,
    refunded,
    credited: invoice.pre_payment_credit_notes_amount + invoice.post_payment_credit_notes_amount,
    status: invoice.status || 'open',
    url: invoice.hosted_invoice_url ?? null
  }
  await tx.query(
    'INSERT INTO products.subscription_invoice(id,subscription_id,remote,data,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET data=$4 WHERE products.subscription_invoice.subscription_id=$2',
    [record.id, id, remote, record, record.date]
  )
}
export async function reconcileBilling(record: Subscription, requestedInvoice?: string, provider?: Stripe) {
  const { organizationId, mode, family } = record
  try {
    const stripe = provider ?? (await billingClient(mode))
    const updated = await changeSubscription(
      { organizationId, mode, family },
      system,
      record.data.billing?.portal ? 'Portal payment' : 'Stripe reconciliation',
      async (current, tx) => {
        if (!current || current.id !== record.id) {
          return null
        }
        const data = current.data,
          b = data.billing
        if (!b || b.checkout !== record.data.billing?.checkout) {
          return null
        }
        if (b.portal) {
          return collectPayment(stripe, tx, current)
        }
        if (!b.remote) {
          const session = await stripe.checkout.sessions.retrieve(b.checkout)
          if (
            (b.customer && stripeId(session.customer) !== b.customer) ||
            session.metadata?.portalAgreement !== current.id ||
            session.metadata.version !== data.terms.version ||
            session.livemode !== (mode === 'live')
          ) {
            conflict()
          }
          if (session.status === 'expired') {
            return data.previousFree ? { ...data.previousFree } : { ...data, status: 'expired', billing: undefined }
          }
          if (session.status !== 'complete') {
            return null
          }
          b.remote = stripeId(session.subscription)
          b.customer = stripeId(session.customer)
          if (!b.remote || !b.customer) {
            conflict()
          }
        }
        const remote = await stripe.subscriptions.retrieve(b.remote, { expand: ['latest_invoice.payments'] })
        if (
          remote.id !== b.remote ||
          stripeId(remote.customer) !== b.customer ||
          remote.livemode !== (mode === 'live') ||
          remote.metadata.portalAgreement !== current.id
        ) {
          conflict()
        }
        const item = remote.items.data[0]
        if (!item || remote.items.data.length !== 1 || item.quantity !== 1) {
          conflict()
        }
        const invoice = typeof remote.latest_invoice === 'object' ? remote.latest_invoice : null
        if (invoice) {
          await invoiceRecord(stripe, tx, current.id, remote.id, invoice)
        }
        if (requestedInvoice && requestedInvoice !== invoice?.id) {
          const older = await stripe.invoices.retrieve(requestedInvoice, { expand: ['payments'] })
          if (stripeId(older.parent?.subscription_details?.subscription) === remote.id) {
            await invoiceRecord(stripe, tx, current.id, remote.id, older)
          }
        }
        const paid =
          invoice?.status === 'paid' &&
          invoice.amount_remaining === 0 &&
          invoice.currency.toUpperCase() === data.terms.currency &&
          stripeId(invoice.parent?.subscription_details?.subscription) === remote.id &&
          invoice.lines.data.some(
            (line) => line.period.end >= item.current_period_end && line.pricing?.price_details?.price === item.price.id
          )
        if (
          remote.status === 'trialing' &&
          data.trialUsed &&
          data.status !== 'trialing' &&
          data.suspendedFrom !== 'trialing'
        ) {
          conflict('Trial already used')
        }
        if (remote.trial_start) {
          data.trialUsed = true
        }
        if (
          data.scheduled &&
          (remote.ended_at ?? 0) * 1000 >= Date.parse(data.scheduled.at) &&
          remote.status === 'canceled'
        ) {
          const finished = applyBoundary(data, remote.ended_at! * 1000)
          if (finished) {
            return { ...finished, billing: undefined }
          }
        }
        if (
          data.upgrade &&
          !remote.pending_update &&
          !matchesPrice(data.upgrade, item.price) &&
          ['void', 'uncollectible'].includes(invoice?.status || '')
        ) {
          delete data.upgrade
        }
        if (data.upgrade && paid && matchesPrice(data.upgrade, item.price) && !remote.pending_update) {
          data.terms = data.upgrade
          delete data.upgrade
        }
        const scheduled = data.scheduled
        if (
          scheduled?.terms &&
          scheduled.terms.interval !== 'free' &&
          item.current_period_start * 1000 >= Date.parse(scheduled.at) &&
          matchesPrice(scheduled.terms, item.price)
        ) {
          if (paid && remote.status === 'active') {
            data.terms = scheduled.terms
            delete data.scheduled
          } else {
            return settlement(
              data,
              remote.status,
              false,
              iso(item.current_period_start),
              iso(item.current_period_end),
              Date.now()
            )
          }
        }
        if (!matchesPrice(data.terms, item.price)) {
          conflict('Unexpected billing terms')
        }
        if (remote.status === 'trialing') {
          if (
            !data.terms.trialDays ||
            !remote.trial_end ||
            !remote.trial_start ||
            (data.terms.requireCard && !remote.default_payment_method)
          ) {
            conflict('Trial prerequisites missing')
          }
          return {
            ...data,
            trialUsed: true,
            previousFree: undefined,
            start: iso(remote.trial_start),
            end: iso(remote.trial_end),
            status: data.suspendedFrom ? 'suspended' : 'trialing'
          }
        }
        if (
          !data.terms.renew &&
          data.terms.fallbackTerms &&
          !data.scheduled &&
          remote.status === 'canceled' &&
          remote.ended_at &&
          data.end &&
          remote.ended_at * 1000 >= Date.parse(data.end)
        ) {
          return freeAgreement(data, data.terms.fallbackTerms, remote.ended_at * 1000)
        }
        if (!data.terms.renew && !data.scheduled && !remote.cancel_at_period_end && remote.status === 'active') {
          await stripe.subscriptions.update(
            remote.id,
            { cancel_at_period_end: true },
            { idempotencyKey: 'end:' + remote.id }
          )
        }
        const next = settlement(
          data,
          remote.status,
          paid,
          iso(item.current_period_start),
          iso(item.current_period_end),
          Date.now()
        )
        if (next.status === 'cancelled') {
          delete next.billing
        }
        if (next.status === 'active') {
          delete next.previousFree
        }
        if (data.suspendedFrom && next.status === 'active') {
          return { ...next, status: 'suspended', suspendedFrom: 'active' }
        }
        return next
      },
      {},
      false
    )
    if (updated?.data.billing?.portal?.intent && !record.data.billing?.portal?.intent) {
      await reconcileBilling(updated, undefined, stripe)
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
  let key: string | undefined, invoice: string | undefined
  if (
    object.object === 'checkout.session' &&
    object.mode === 'setup' &&
    object.metadata?.portalAgreement &&
    event.type === 'checkout.session.completed'
  ) {
    const mode = event.livemode ? 'live' : 'sandbox'
    const stripe = await billingClient(mode)
    const session = await stripe.checkout.sessions.retrieve(object.id, { expand: ['setup_intent'] })
    const [current] = await rows<Subscription>(
      `SELECT ${projection} FROM products.subscription WHERE id=$1 AND mode=$2`,
      [session.metadata?.portalAgreement, mode]
    )
    const b = current?.data.billing
    if (
      !current ||
      !b?.remote ||
      !b.customer ||
      session.metadata?.remote !== b.remote ||
      stripeId(session.customer) !== b.customer
    ) {
      return true
    }
    const intent = session.setup_intent
    if (
      !intent ||
      typeof intent === 'string' ||
      intent.status !== 'succeeded' ||
      stripeId(intent.customer) !== b.customer ||
      !intent.payment_method
    ) {
      conflict()
    }
    const { organizationId, family } = current
    await changeSubscription(
      { organizationId, family, mode },
      system,
      'Payment method updated',
      async (latest) => {
        const billing = latest?.data.billing
        if (!latest || !billing?.remote || billing.remote !== b.remote || billing.setup !== session.id) {
          return null
        }
        await stripe.subscriptions.update(
          billing.remote,
          { default_payment_method: stripeId(intent.payment_method) },
          { idempotencyKey: 'method:' + session.id }
        )
        delete billing.setup
        return latest.data
      },
      {},
      false
    )
    await reconcileBilling(current)
    return true
  }
  if (object.object === 'checkout.session' && object.mode === 'subscription') {
    key = object.id
  }
  if (object.object === 'subscription') {
    key = object.id
  }
  if (object.object === 'invoice') {
    key = stripeId(object.parent?.subscription_details?.subscription)
    invoice = object.id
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
      const payments = await (
        await billingClient(event.livemode ? 'live' : 'sandbox')
      ).invoicePayments.list({ payment: { type: 'payment_intent', payment_intent: intent } })
      invoice = stripeId(payments.data[0]?.invoice)
      if (invoice) {
        key = stripeId(
          (await (await billingClient(event.livemode ? 'live' : 'sandbox')).invoices.retrieve(invoice)).parent
            ?.subscription_details?.subscription
        )
      }
    }
  }
  if (object.object === 'credit_note') {
    invoice = stripeId(object.invoice)
    if (invoice) {
      key = stripeId(
        (await (await billingClient(event.livemode ? 'live' : 'sandbox')).invoices.retrieve(invoice)).parent
          ?.subscription_details?.subscription
      )
    }
  }
  if (!key) {
    return false
  }
  const [record] = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE mode=$1 AND (data->'billing'->>'checkout'=$2 OR data->'billing'->>'remote'=$2)`,
    [event.livemode ? 'live' : 'sandbox', key]
  )
  if (record) {
    await reconcileBilling(record, invoice)
  } else if (invoice) {
    const [history] = await rows<{ subscription_id: string }>(
      `SELECT i.subscription_id FROM products.subscription_invoice i JOIN products.subscription s ON s.id=i.subscription_id
       WHERE i.remote=$1 AND i.id=$2 AND s.mode=$3`,
      [key, invoice, event.livemode ? 'live' : 'sandbox']
    )
    if (history) {
      const stripe = await billingClient(event.livemode ? 'live' : 'sandbox')
      const original = await stripe.invoices.retrieve(invoice, { expand: ['payments'] })
      await transaction((tx) => invoiceRecord(stripe, tx, history.subscription_id, key!, original))
    }
  }
  return true
}
export async function retryBilling() {
  const due = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE data->'billing' IS NOT NULL AND (
      (data->'billing'->'portal' IS NULL AND (checked_at IS NULL OR checked_at<now()-interval '10 minutes'))
      OR ((checked_at IS NULL OR checked_at<now()-interval '30 seconds') AND (
        data->>'status'='pending' OR data->'billing'->>'setup' IS NOT NULL
        OR (data->'billing'->'portal' IS NOT NULL AND (
          (data->>'status' IN ('active','trialing') AND data->>'end'<=$1)
          OR (data->>'status'='past_due' AND data->>'graceEnd'<=$1)
          OR data->'scheduled'->>'at'<=$1
        ))
      ))
    ) ORDER BY checked_at NULLS FIRST LIMIT 20`,
    [new Date().toISOString()]
  )
  for (const item of due) {
    try {
      await reconcileBilling(item)
    } catch {
      console.error('Billing reconciliation failed', item.id)
    }
  }
}
export async function updateBilling(scope: Scope, current: Subscription, next: Agreement) {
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
    return
  }
  const remote = current.data.billing?.remote
  if (!remote) {
    return
  }
  const stripe = await billingClient(scope.mode)
  const key = { idempotencyKey: 'action:' + current.id + ':' + current.revision }
  if (next.status === 'cancelled') {
    delete next.billing
  }
  const target = next.scheduled?.terms
  if (next.scheduled && !current.data.scheduled && target && target.interval !== 'free') {
    if (target.currency !== current.data.terms.currency || !current.data.end) {
      conflict()
    }
    const source = await stripe.subscriptions.retrieve(remote)
    const item = source.items.data[0]
    if (
      !item ||
      !matchesPrice(current.data.terms, item.price) ||
      item.current_period_end * 1000 !== Date.parse(current.data.end)
    ) {
      conflict()
    }
    const product = await stripe.products.create(
      { name: target.title, tax_code: target.taxCode },
      { idempotencyKey: 'plan:' + target.version }
    )
    const schedule = await stripe.subscriptionSchedules.create(
      { from_subscription: remote },
      { idempotencyKey: 'schedule:' + current.id + ':' + current.revision }
    )
    await stripe.subscriptionSchedules.update(
      schedule.id,
      {
        end_behavior: 'release',
        proration_behavior: 'none',
        phases: [
          {
            start_date: schedule.current_phase!.start_date,
            end_date: item.current_period_end,
            items: [{ price: item.price.id, quantity: 1 }],
            ...(source.status === 'trialing' ? { trial_end: item.current_period_end } : {}),
            automatic_tax: { enabled: true }
          },
          {
            duration: { interval: target.interval, interval_count: 1 },
            proration_behavior: 'none',
            items: [
              {
                price_data: {
                  product: product.id,
                  currency: target.currency.toLowerCase(),
                  unit_amount: target.amount,
                  tax_behavior: target.taxBehavior,
                  recurring: { interval: target.interval }
                },
                quantity: 1
              }
            ],
            automatic_tax: { enabled: true }
          }
        ]
      },
      key
    )
  } else if (next.scheduled && (!current.data.scheduled || !target || target.interval === 'free')) {
    const source = await stripe.subscriptions.retrieve(remote)
    const schedule = stripeId(source.schedule)
    if (schedule) {
      await stripe.subscriptionSchedules.release(schedule)
    }
    if (!source.cancel_at_period_end) {
      await stripe.subscriptions.update(remote, { cancel_at_period_end: true }, key)
    }
  } else if (next.status === 'cancelled' || next.status === 'free') {
    await stripe.subscriptions.cancel(remote, {}, key)
  } else if (next.status === 'trialing' && next.end !== current.data.end && next.end) {
    await stripe.subscriptions.update(
      remote,
      { trial_end: Date.parse(next.end) / 1000, proration_behavior: 'none' },
      key
    )
  }
}
export async function upgradePrice(current: Subscription, target: Terms, date: number, preview: boolean) {
  const b = current.data.billing
  if (
    !b?.remote ||
    !b.customer ||
    target.interval === 'free' ||
    target.currency !== current.data.terms.currency ||
    current.data.status !== 'active' ||
    current.data.scheduled ||
    current.data.upgrade
  ) {
    conflict()
  }
  const stripe = await billingClient(current.mode)
  const remote = await stripe.subscriptions.retrieve(b.remote)
  const item = remote.items.data[0]
  if (
    !item ||
    remote.status !== 'active' ||
    remote.pending_update ||
    stripeId(remote.customer) !== b.customer ||
    !matchesPrice(current.data.terms, item.price)
  ) {
    conflict()
  }
  const product = await stripe.products.create(
    { name: target.title, tax_code: target.taxCode },
    { idempotencyKey: 'plan:' + target.version }
  )
  const items = [
    {
      id: item.id,
      price_data: {
        product: product.id,
        currency: target.currency.toLowerCase(),
        unit_amount: target.amount,
        tax_behavior: target.taxBehavior,
        recurring: { interval: target.interval }
      }
    }
  ]
  const details = { items, proration_date: date, proration_behavior: 'always_invoice' as const }
  if (preview) {
    return (await stripe.invoices.createPreview({ subscription: b.remote, subscription_details: details })).amount_due
  }
  await stripe.subscriptions.update(
    b.remote,
    { ...details, payment_behavior: 'pending_if_incomplete' },
    { idempotencyKey: 'upgrade:' + current.id + ':' + current.revision }
  )
}
