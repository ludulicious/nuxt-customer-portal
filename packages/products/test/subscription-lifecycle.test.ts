import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectiveRights, lifecycle, type Agreement } from '../shared/agreement'
import { newPlan } from '../shared/subscriptions'
export const example: Agreement = {
  terms: {
    ...newPlan(),
    family: 'care',
    productId: 'pro',
    title: 'Pro',
    version: '1',
    amount: 12000,
    currency: 'EUR',
    taxBehavior: 'inclusive',
    taxCode: 'txcd_10000000',
    interval: 'year',
    rights: ['support']
  },
  status: 'active',
  start: '2025-01-01T00:00:00Z',
  end: '2026-01-01T00:00:00Z',
  trialUsed: false
}
test('access is half-open and suspension and cancellation are distinct', () => {
  const end = Date.parse(example.end!)
  const result = lifecycle(example, 'cancel', end - 1)
  assert.equal(result.status, 'active')
  assert.deepEqual(effectiveRights(result, end - 1), ['support'])
  assert.deepEqual(effectiveRights(result, end), [])
  const paused = lifecycle(result, 'suspend', end - 1)
  assert.deepEqual(effectiveRights(paused, end - 1), [])
  assert.equal(lifecycle(paused, 'restore', end - 1).status, 'active')
  assert.throws(() => lifecycle(paused, 'restore', end))
})
