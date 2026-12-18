import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyProduct, productSchema } from '../shared/validation'
import { newPlan, planPrices } from '../shared/subscriptions'

const plan = { ...newPlan(), family: 'maintenance' }
const data = { ...emptyProduct(), type: 'subscription', slug: 'care', subscription: plan }
data.content.en.title = 'Care'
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
