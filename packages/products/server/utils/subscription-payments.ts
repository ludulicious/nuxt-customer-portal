import { trialLength } from '../../shared/subscription-trial'
import type Stripe from 'stripe'
import type { PoolClient } from 'pg'
import type { Agreement, PortalBilling, Subscription, Terms } from '../../shared/agreement'
import { applyBoundary, freeAgreement } from '../../shared/agreement'
import { settlement, upgradeDescription, type BillingInvoice } from '../../shared/subscription-billing'
import { periodEnd, subscriptionRate, upgradeTotal } from '../../shared/subscription-period'
import type { Store } from './access'
import { orderIntegration } from './contracts'
import { rows, transaction } from './database'
import { developmentSandboxEffectsEnabled } from './development'
import { storeOrigin } from './store-origin'
import { subscriptionCustomer, type CheckoutBuyer } from './subscription-customer'
import { conflict, type SubscriptionChange } from './subscription-ledger'
import { publishedFallback } from './subscription-catalog'
import { recoverySchedule, type Plan } from '../../shared/subscriptions'
import { nextPaymentAttempt, retryableDecline } from '../../shared/subscription-recovery'

const providerId = (value: string | { id: string } | null) => (typeof value === 'string' ? value : value?.id)
const live = (mode: Store['mode']) => mode === 'live'

export function totals(terms: Terms, profile: Pick<PortalBilling, 'rate'>) {
  const calculate = orderIntegration().subscriptionTotals
  if (!calculate) {
    conflict('Enable invoice-products to bill subscriptions')
  }
  return calculate(terms.amount, terms.taxBehavior === 'inclusive', profile.rate)
}

export async function billingRate(store: Store, address?: string | null) {
  const country = (address ?? '').trim().split(/\r?\n/).pop()!.trim()
  const sender = orderIntegration().subscriptionSender
  if (!sender) {
    conflict()
  }
  return subscriptionRate(country, await sender(store.organization_id), process.env.PRODUCTS_SUBSCRIPTION_VAT_RATES)
}
export async function paymentProfile(store: Store, buyer: CheckoutBuyer): Promise<PortalBilling> {
  const [profile] = await rows<{
    name: string
    address: string
    locale: Store['default_locale'] | null
    email: string | null
    vat: string | null
  }>(
    'SELECT official_name AS name,address,preferred_locale AS locale,invoice_email AS email,vat_number AS vat FROM clients.client_profile WHERE organization_id=$1 AND archived_at IS NULL',
    [buyer.organizationId]
  )
  if (!profile?.address || !profile.name) {
    conflict('Complete your billing name and address first')
  }
  const rate = await billingRate(store, profile.address)
  if (rate === undefined) {
    conflict('No subscription VAT rate configured for this billing country')
  }
  const issueInvoices = live(store.mode) || developmentSandboxEffectsEnabled()
  if (issueInvoices) {
    await orderIntegration().assertReady(store.organization_id)
  }
  return {
    storeId: store.organization_id,
    locale: profile.locale || store.default_locale,
    email: profile.email || buyer.email,
    vat: profile.vat ?? undefined,
    address: profile.address,
    name: profile.name,
    rate,
    issueInvoices
  }
}

function activateTrial(data: Agreement, now: number) {
  const days = trialLength(data.terms, data)
  if (!days || (data.terms.requireCard && !data.billing?.portal?.method)) {
    conflict()
  }
  data.status = 'trialing'
  data.trialUsed = true
  data.start = new Date(now).toISOString()
  data.end = new Date(now + days * 86400000).toISOString()
  delete data.previousFree
}

export function verifiedMethod(session: Stripe.Checkout.Session, record: Subscription) {
  const setup = session.setup_intent
  if (
    session.mode !== 'setup' ||
    session.status !== 'complete' ||
    session.metadata?.portalPayment !== record.id ||
    session.livemode !== live(record.mode) ||
    providerId(session.customer) !== record.data.billing?.customer ||
    !setup ||
    typeof setup === 'string' ||
    setup.status !== 'succeeded' ||
    setup.livemode !== session.livemode ||
    providerId(setup.customer) !== record.data.billing?.customer ||
    setup.metadata?.portalPayment !== record.id
  ) {
    conflict()
  }
  return providerId(setup.payment_method) ?? conflict()
}

export async function startPayment(
  stripe: Stripe,
  data: Agreement,
  store: Store,
  id: string,
  key: string,
  buyer: CheckoutBuyer,
  agreedTotal: number
) {
  const t = data.terms
  const trial = trialLength(t, data)
  const profile = await paymentProfile(store, buyer)
  if (totals(t, profile).total !== agreedTotal) {
    conflict('Checkout total changed')
  }
  if (trial && !t.requireCard) {
    data.billing = { checkout: 'trial:' + key, payer: buyer.userId, portal: profile }
    activateTrial(data, Date.now())
    return null
  }
  const customer = await subscriptionCustomer(stripe, store.mode, buyer, t.currency, key)
  const session = await hostedPayment(stripe, id, customer.id, t, key, !!trial, totals(t, profile).total)
  data.billing = { checkout: session.id, customer: customer.id, payer: buyer.userId, portal: profile }
  return session.url
}

async function hostedPayment(
  stripe: Stripe,
  id: string,
  customer: string,
  t: Terms,
  key: string,
  setup: boolean,
  amount: number,
  expires?: number
) {
  const metadata = { portalPayment: id, version: t.version }
  const session = await stripe.checkout.sessions.create(
    {
      customer,
      expires_at: expires,
      client_reference_id: id,
      metadata,
      payment_method_types: ['card'],
      billing_address_collection: 'auto',
      ...(setup
        ? { mode: 'setup' as const, currency: t.currency.toLowerCase(), setup_intent_data: { metadata } }
        : {
            mode: 'payment' as const,
            invoice_creation: { enabled: false },
            payment_intent_data: { metadata, setup_future_usage: t.renew ? 'off_session' : undefined },
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: t.currency.toLowerCase(),
                  unit_amount: amount,
                  product_data: { name: t.title }
                }
              }
            ]
          }),
      success_url: storeOrigin() + '/subscriptions?payment=return&family=' + encodeURIComponent(t.family),
      cancel_url: storeOrigin() + '/subscriptions?payment=cancelled'
    },
    { idempotencyKey: 'payment:' + key }
  )
  if (!session.url) {
    conflict()
  }
  return session
}

export function previewUpgrade(data: Agreement, target: Terms, date: number) {
  const profile = data.billing?.portal
  if (!profile || profile.intent || profile.action || !data.end || target.interval !== data.terms.interval) {
    conflict()
  }
  // With too little time left for a hosted payment, switch at renewal.
  if (Date.parse(data.end) < Date.now() + 1900000) {
    return 0
  }
  return upgradeTotal(
    totals(data.terms, profile).total,
    totals(target, profile).total,
    data.start,
    data.end,
    date * 1000
  )
}

export async function followUp(
  stripe: Stripe,
  record: Subscription,
  buyer: CheckoutBuyer,
  upgrade?: { amount: number; date: number }
) {
  const data = record.data
  const b = data.billing!
  const profile = b.portal!
  if (profile.intent || b.payer !== buyer.userId || data.status === 'pending' || data.suspendedFrom) {
    conflict()
  }
  if (data.status === 'past_due' && data.graceEnd && Date.parse(data.graceEnd) <= Date.now()) {
    conflict()
  }
  if (b.setup) {
    const session = await stripe.checkout.sessions.retrieve(b.setup)
    if (
      session.status !== 'open' ||
      providerId(session.customer) !== b.customer ||
      session.metadata?.portalPayment !== record.id ||
      !session.url
    ) {
      conflict()
    }
    return session.url
  }
  const key = 'action:' + record.id + ':' + record.revision
  if (!b.customer) {
    b.customer = (await subscriptionCustomer(stripe, record.mode, buyer, data.terms.currency, key)).id
  }
  const recover = ['past_due', 'suspended'].includes(data.status)
  const target = data.upgrade ?? (recover ? data.scheduled?.terms : null) ?? data.terms
  const amount = upgrade?.amount ?? (recover ? totals(target, profile).total : 0)
  const kind = upgrade ? 'upgrade' : recover ? 'recover' : 'method'
  if (amount && profile.issueInvoices) {
    await orderIntegration().assertReady(profile.storeId)
  }
  const start = upgrade ? new Date(upgrade.date * 1000).toISOString() : data.end!
  const expires = upgrade ? Math.floor(Math.min(Date.now() + 3600000, Date.parse(data.end!)) / 1000) : undefined
  const session = await hostedPayment(stripe, record.id, b.customer, target, key, kind === 'method', amount, expires)
  b.setup = session.id
  profile.action = { kind, amount, start }
  return session.url
}

async function completeAction(stripe: Stripe, tx: PoolClient, record: Subscription, now: number) {
  const data = record.data
  const b = data.billing!
  const profile = b.portal!
  const action = profile.action!
  const setup = action.kind === 'method'
  const session = await stripe.checkout.sessions.retrieve(b.setup!, {
    expand: [setup ? 'setup_intent' : 'payment_intent']
  })
  if (
    session.id !== b.setup ||
    session.livemode !== live(record.mode) ||
    session.metadata?.portalPayment !== record.id ||
    providerId(session.customer) !== b.customer
  ) {
    conflict()
  }
  if (session.status === 'open') {
    // Close an abandoned checkout before changing access. A racing payment is
    // reconciled on the next pass if Stripe refuses to expire the session.
    const deadline = setup ? data.end : action.kind === 'recover' && data.status === 'past_due' ? data.graceEnd : null
    if (!deadline || Date.parse(deadline) > now) {
      return null
    }
    await stripe.checkout.sessions.expire(session.id)
    delete profile.action
    delete b.setup
    return data
  }
  if (session.status === 'expired') {
    delete data.upgrade
    delete profile.action
    delete b.setup
    return data
  }
  if (session.status !== 'complete') {
    return null
  }
  if (setup) {
    profile.method = verifiedMethod(session, record)
    delete profile.action
    delete b.setup
    return data
  }
  const intent = session.payment_intent
  if (session.mode !== 'payment' || session.payment_status !== 'paid' || !intent || typeof intent === 'string') {
    return null
  }
  const target = data.upgrade ?? data.scheduled?.terms ?? data.terms
  const start =
    action.kind === 'recover' && data.status === 'suspended'
      ? new Date(intent.created * 1000).toISOString()
      : action.start
  return paid(tx, record, intent, target, start)
}

async function paid(tx: PoolClient, record: Subscription, intent: Stripe.PaymentIntent, terms: Terms, start: string) {
  const data = record.data
  const billing = data.billing!
  const profile = billing.portal!
  const upgrade = profile.action?.kind === 'upgrade'
  const samePeriod = upgrade && data.terms.interval === terms.interval
  const { net, tax, total } = upgrade
    ? orderIntegration().subscriptionTotals!(profile.action!.amount, true, profile.rate)
    : totals(terms, profile)
  const method = providerId(intent.payment_method)
  if (
    intent.status !== 'succeeded' ||
    intent.amount_received !== total ||
    intent.amount !== total ||
    intent.livemode !== live(record.mode) ||
    intent.currency !== terms.currency.toLowerCase() ||
    providerId(intent.customer) !== billing.customer ||
    intent.metadata.portalPayment !== record.id ||
    intent.metadata.version !== terms.version ||
    !method
  ) {
    conflict('Subscription payment does not match')
  }
  const anchor =
    ((upgrade && !samePeriod) || data.status === 'suspended' ? undefined : profile.anchor) ??
    new Date(start).getUTCDate()
  const end = samePeriod ? data.end! : periodEnd(start, terms.interval, anchor)
  const invoice = orderIntegration().subscriptionInvoice
  if (!invoice) {
    conflict()
  }
  const description = upgrade ? upgradeDescription(data.terms.title, terms.title, profile.locale) : terms.title
  const title = description + ' · ' + start.slice(0, 10) + ' – ' + end.slice(0, 10)
  const document = profile.issueInvoices
    ? await invoice(tx, {
        clientId: record.organizationId,
        profile,
        payment: intent.id,
        title,
        currency: terms.currency,
        net,
        tax,
        total
      })
    : undefined
  const receipt: BillingInvoice = {
    id: document?.id ?? intent.id,
    number: document?.number ?? 'TEST',
    date: new Date().toISOString(),
    currency: terms.currency,
    total,
    tax,
    paid: total,
    refunded: 0,
    credited: 0,
    status: 'paid',
    url: document ? '/invoices/' + document.id : null
  }
  delete profile.intent
  delete profile.recovery
  delete profile.action
  delete billing.setup
  if (samePeriod) {
    start = data.start
  }
  profile.anchor = anchor
  profile.method = method
  profile.invoiceId = document?.id
  return {
    terms,
    start,
    end,
    billing,
    status: 'active',
    trialUsed: data.trialUsed,
    payment: { id: intent.id, receipt }
  } satisfies SubscriptionChange
}

async function initialPayment(stripe: Stripe, tx: PoolClient, record: Subscription) {
  const data = record.data
  const billing = data.billing!
  const trial = trialLength(data.terms, data)
  const session = await stripe.checkout.sessions.retrieve(billing.checkout, {
    expand: [trial ? 'setup_intent' : 'payment_intent']
  })
  if (
    session.id !== billing.checkout ||
    session.mode !== (trial ? 'setup' : 'payment') ||
    session.livemode !== live(record.mode) ||
    session.metadata?.portalPayment !== record.id ||
    session.metadata.version !== data.terms.version ||
    providerId(session.customer) !== billing.customer
  ) {
    conflict()
  }
  if (session.status === 'expired') {
    return data.previousFree ?? { ...data, status: 'expired' as const, billing: undefined }
  }
  if (session.status !== 'complete') {
    return null
  }
  if (trial) {
    billing.portal!.method = verifiedMethod(session, record)
    activateTrial(data, Date.now())
    return data
  }
  if (session.payment_status !== 'paid') {
    return null
  }
  const intent = session.payment_intent
  if (!intent || typeof intent === 'string') {
    conflict()
  }
  return paid(tx, record, intent, data.terms, new Date(intent.created * 1000).toISOString())
}

async function unpaidBoundary(tx: PoolClient, record: Subscription, data: Agreement, now: number) {
  if (!data.graceEnd || Date.parse(data.graceEnd) > now || data.suspendedFrom) {
    return null
  }
  if (data.terms.fallback && !data.terms.fallbackTerms) {
    data.terms.fallbackTerms = await publishedFallback(data.terms, data.billing!.portal!.storeId, record.mode, tx)
  }
  return applyBoundary({ ...data, status: 'past_due' }, now)
}

export async function collectPayment(
  stripe: Stripe,
  tx: PoolClient,
  record: Subscription,
  now = Date.now()
): Promise<SubscriptionChange | null> {
  const data = record.data
  const billing = data.billing
  if (!billing?.portal) {
    return null
  }
  const profile = billing.portal
  if (profile.action && billing.setup) {
    const result = await completeAction(stripe, tx, record, now)
    if (result?.status === 'past_due' && !result.billing?.setup) {
      return (await unpaidBoundary(tx, record, result, now)) ?? result
    }
    return result
  }
  if (data.status === 'pending') {
    return initialPayment(stripe, tx, record)
  }
  if (!data.end || Date.parse(data.end) > now) {
    return null
  }
  if (data.scheduled && (!data.scheduled.terms || data.scheduled.terms.interval === 'free')) {
    const next = applyBoundary(data, now)
    return next ? { ...next, billing: undefined } : null
  }
  if (data.suspendedFrom) {
    return null
  }
  if (data.status === 'past_due' && !profile.intent) {
    const retryAt = profile.recovery?.nextAttempt
    if (!data.graceEnd || Date.parse(data.graceEnd) <= now || !retryAt || Date.parse(retryAt) > now) {
      return unpaidBoundary(tx, record, data, now)
    }
  }
  if (!['active', 'trialing', 'past_due'].includes(data.status)) {
    return null
  }
  if (data.status === 'active' && !data.scheduled && !data.terms.renew) {
    return data.terms.fallbackTerms
      ? freeAgreement(data, data.terms.fallbackTerms, now)
      : { ...data, status: 'expired', billing: undefined }
  }
  const terms = data.scheduled?.terms ?? data.terms
  const failed = async (retry = false) => {
    const unpaid = settlement(data, 'past_due', false, data.start, data.end!, now)
    if (!profile.recovery) {
      // Take one snapshot per missed renewal. Catalogue edits cannot restart a running schedule.
      const {
        rows: [product]
      } = await tx.query<{ plan: Plan }>(
        `SELECT data->'subscription' AS plan FROM products.product
         WHERE store_id=$1 AND id=$2 AND data#>>'{subscription,family}'=$3`,
        [profile.storeId, terms.productId, record.family]
      )
      profile.recovery = recoverySchedule({
        ...product?.plan,
        graceDays: data.terms.graceDays
      })
    }
    profile.recovery.nextAttempt = retry
      ? nextPaymentAttempt(profile.recovery.retryDays, data.end!, unpaid.graceEnd!, now)
      : undefined
    return (await unpaidBoundary(tx, record, unpaid, now)) ?? unpaid
  }
  if (!profile.method || !billing.customer) {
    return failed()
  }
  if (!profile.intent) {
    if (profile.issueInvoices) {
      await orderIntegration().assertReady(profile.storeId)
    }
    // Persist the unconfirmed intent first. Even after an outage longer than
    // Stripe's idempotency window we only ever confirm this stored payment.
    const intent = await stripe.paymentIntents.create(
      {
        amount: totals(terms, profile).total,
        currency: terms.currency.toLowerCase(),
        customer: billing.customer,
        payment_method: profile.method,
        payment_method_types: ['card'],
        description: terms.title,
        metadata: { portalPayment: record.id, version: terms.version }
      },
      { idempotencyKey: 'renew:' + record.id + ':' + record.revision }
    )
    profile.intent = intent.id
    return data
  }
  let intent = await stripe.paymentIntents.retrieve(profile.intent)
  if (
    intent.id !== profile.intent ||
    intent.metadata.portalPayment !== record.id ||
    intent.metadata.version !== terms.version ||
    providerId(intent.customer) !== billing.customer ||
    intent.amount !== totals(terms, profile).total ||
    intent.currency !== terms.currency.toLowerCase() ||
    intent.livemode !== live(record.mode)
  ) {
    conflict()
  }
  if (intent.status === 'requires_confirmation' && data.graceEnd && Date.parse(data.graceEnd) <= now) {
    intent = await stripe.paymentIntents.cancel(profile.intent)
  }
  if (intent.status === 'requires_confirmation') {
    try {
      intent = await stripe.paymentIntents.confirm(
        profile.intent,
        { off_session: true },
        { idempotencyKey: 'collect:' + profile.intent }
      )
    } catch (error) {
      if ((error as { type?: string }).type !== 'StripeCardError') {
        throw error
      }
      intent = await stripe.paymentIntents.retrieve(profile.intent)
    }
  }
  if (intent.status === 'succeeded') {
    return paid(tx, record, intent, terms, data.end)
  }
  const retry = intent.status === 'requires_payment_method' && retryableDecline(intent.last_payment_error)
  if (['requires_payment_method', 'requires_action'].includes(intent.status)) {
    intent = await stripe.paymentIntents.cancel(profile.intent)
  }
  if (intent.status !== 'canceled') {
    return null
  }
  delete profile.intent
  return failed(retry)
}

export async function creditPayment(stripe: Stripe, payment: string, mode: Store['mode']) {
  return transaction(async (tx) => {
    const [item] = await rows<{
      data: BillingInvoice
      client: string
      subscription: string
      profile: PortalBilling
      title: string
    }>(
      `SELECT e.receipt AS data,s.organization_id AS client,s.id AS subscription,
        e.current_state#>'{billing,portal}' AS profile, e.current_state#>>'{terms,title}' AS title
       FROM products.subscription_event e
       JOIN products.subscription s ON s.id=e.subscription_id WHERE e.payment_id=$1 AND s.mode=$2 FOR UPDATE OF e`,
      [payment, mode],
      tx
    )
    if (!item) {
      return false
    }
    const receipt = item.data
    const intent = await stripe.paymentIntents.retrieve(payment, { expand: ['latest_charge'] })
    const charge = intent.latest_charge
    if (
      !charge ||
      typeof charge === 'string' ||
      intent.livemode !== live(mode) ||
      intent.metadata.portalPayment !== item.subscription ||
      intent.currency !== receipt.currency.toLowerCase() ||
      intent.amount_received !== receipt.total
    ) {
      conflict()
    }
    const refunded = charge.amount_refunded
    if (refunded <= receipt.refunded) {
      return true
    }
    if (receipt.url) {
      const invoice = orderIntegration().subscriptionInvoice
      if (!item.profile || !invoice) {
        conflict()
      }
      const total = receipt.refunded - refunded
      const tax =
        Math.round((receipt.tax * receipt.refunded) / receipt.total) -
        Math.round((receipt.tax * refunded) / receipt.total)
      await invoice(tx, {
        clientId: item.client,
        profile: item.profile,
        payment,
        title: item.title,
        currency: receipt.currency,
        net: total - tax,
        tax,
        total,
        originalInvoiceId: receipt.id,
        refunded
      })
      receipt.credited = refunded
    }
    receipt.refunded = refunded
    await tx.query('UPDATE products.subscription_event SET receipt=$2 WHERE payment_id=$1', [payment, receipt])
    return true
  })
}
