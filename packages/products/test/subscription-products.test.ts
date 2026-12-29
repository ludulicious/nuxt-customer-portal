import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyProduct, productSchema } from '../shared/validation'
import { productValidationMessage } from '../shared/validation-messages'
import { resolveCheckoutReturnUrl } from '../shared/checkout-query'
import { changeIntervals, newPlan, planPrices, recoverySchedule } from '../shared/subscriptions'

const plan = { ...newPlan(), family: 'maintenance' }
const data = { ...emptyProduct(), type: 'subscription', slug: 'care', subscription: plan }
data.content.en.title = 'Care'
test('payment retries and notices use separate days strictly inside the grace period', () => {
  assert.equal(plan.graceDays, 7)
  assert.deepEqual(recoverySchedule(plan), { retryDays: [2, 4], paymentReminderDays: [4, 6] })
  assert.deepEqual(recoverySchedule({ graceDays: 3 }), { retryDays: [2], paymentReminderDays: [] })
  assert.deepEqual(recoverySchedule({ graceDays: 0 }), { retryDays: [], paymentReminderDays: [] })
  const custom = { ...plan, retryDays: [], paymentReminderDays: [5, 1] }
  const saved = productSchema.parse({ ...data, subscription: custom })
  assert.deepEqual(recoverySchedule(saved.subscription!), { retryDays: [], paymentReminderDays: [1, 5] })
  for (const field of ['retryDays', 'paymentReminderDays']) {
    for (const days of [[1, 1], [0], [1.5], [7], [9]]) {
      assert.equal(productSchema.safeParse({ ...data, subscription: { ...plan, [field]: days } }).success, false)
    }
  }
})

test('plans support one or both intervals in minor units', () => {
  const both = { ...plan, intervals: 'both' as const, annual: { EUR: 9900 } }
  assert.ok(productSchema.safeParse(data).success)
  assert.deepEqual(
    planPrices({ subscription: both, prices: [{ ...data.prices[0]!, id: 'v1' }] }).map((p) => [p.interval, p.amount]),
    [
      ['month', 1000],
      ['year', 9900]
    ]
  )
  for (const subscription of [
    undefined,
    { ...plan, intervals: 'both' },
    { ...both, annual: { EUR: 0 } },
    { ...plan, trialDays: 2, reminderDays: 3 }
  ]) {
    assert.equal(productSchema.safeParse({ ...data, subscription }).success, false)
  }
  assert.equal(productSchema.safeParse({ ...data, prices: [] }).success, false)
  assert.ok(productSchema.safeParse({ ...data, isFree: true, prices: [] }).success)
  assert.ok(productSchema.safeParse({ ...data, type: 'service', subscription: undefined }).success)
})

test('changing intervals preserves only the matching totals across saves in every currency', () => {
  const prices = [
    { currency: 'EUR', amount: 1500, taxBehavior: 'inclusive' as const },
    { currency: 'USD', amount: 1700, taxBehavior: 'exclusive' as const }
  ]
  let subscription = { ...plan }
  changeIntervals(subscription, prices, 'year')
  assert.deepEqual(
    prices.map((p) => p.amount),
    [0, 0]
  )
  assert.equal(productSchema.safeParse({ ...data, prices, subscription }).success, false)
  prices[0]!.amount = 15000
  prices[1]!.amount = 17000
  for (const interval of ['year', 'month', 'both', 'year', 'both', 'month', 'year', 'both'] as const) {
    changeIntervals(subscription, prices, interval)
    subscription = productSchema.parse(JSON.parse(JSON.stringify({ ...data, prices, subscription }))).subscription!
    assert.deepEqual(
      prices.map((p) => p.amount),
      interval === 'year' ? [15000, 17000] : [1500, 1700]
    )
    assert.deepEqual(subscription.annual, interval === 'both' ? { EUR: 15000, USD: 17000 } : {})
    const offers = planPrices({ prices: prices.map((p) => ({ ...p, id: p.currency })), subscription })
    assert.equal(offers.length, interval === 'both' ? 4 : 2)
    if (interval !== 'both') {
      assert.ok(offers.every((p) => p.interval === interval))
    }
  }
})

test('plan errors identify the affected control and its translation', () => {
  const input = {
    ...data,
    prices: [{ ...data.prices[0]!, amount: 0 }],
    subscription: { ...plan, family: 'Invalid Family', intervals: 'both', trialDays: 5, reminderDays: 5 }
  }
  const parsed = productSchema.safeParse(input)
  assert.ok(!parsed.success)
  const messages = Object.fromEntries(
    parsed.error.issues.map((i) => [i.path.join('.'), productValidationMessage(i, input).key])
  )
  assert.deepEqual(messages, {
    'subscription.family': 'products.validation.family',
    'subscription.reminderDays': 'products.validation.reminderDays',
    'prices.0.amount': 'products.validation.positivePrice',
    'subscription.annual.EUR': 'products.validation.positivePrice'
  })
})

test('plan pages can omit a default return link while retaining valid explicit links', () => {
  const configured = 'https://example.test/one-time'
  const portal = 'https://portal.example.test'
  const admin = portal + '/admin/products/care'
  assert.equal(resolveCheckoutReturnUrl(undefined, configured, portal), configured)
  for (const candidate of [undefined, 'https://other.example.test', 'javascript:alert(1)']) {
    assert.equal(resolveCheckoutReturnUrl(candidate, configured, portal, ''), '')
  }
  for (const candidate of [admin, 'https://example.test/plans']) {
    assert.equal(resolveCheckoutReturnUrl(candidate, configured, portal, ''), candidate)
  }
})
