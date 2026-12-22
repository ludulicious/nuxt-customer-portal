import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectiveRights, lifecycle } from '../shared/agreement'
import { adminActions } from '../shared/subscription-admin'
import { settlement } from '../shared/subscription-billing'
import { example } from './subscription-fixture'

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

test('manual suspension during grace survives reconciliation and can only be restored before the deadline', () => {
  const end = Date.parse(example.end!)
  const failed = settlement(example, 'past_due', false, example.start, example.end!, end)
  const deadline = Date.parse(failed.graceEnd!)
  const paused = lifecycle(failed, 'suspend', end + 1)
  const synced = settlement(paused, 'past_due', false, example.start, example.end!, deadline - 1)
  assert.equal(synced.status, 'suspended')
  assert.deepEqual(effectiveRights(synced, deadline - 1), [])
  assert.deepEqual(adminActions(synced, deadline - 1), ['restore', 'cancel', 'rights'])
  const restored = lifecycle(synced, 'restore', deadline - 1)
  assert.equal(restored.status, 'past_due')
  assert.equal(restored.graceEnd, failed.graceEnd)
  assert.deepEqual(effectiveRights(restored, deadline - 1), example.terms.rights)
  assert.deepEqual(effectiveRights(restored, deadline), [])
  assert.ok(!adminActions(synced, deadline).includes('restore'))
  assert.throws(() => lifecycle(synced, 'restore', deadline))
  assert.throws(() => lifecycle({ ...synced, graceEnd: undefined }, 'restore', end - 1))
})

test('assignment actions match current state and scheduled billing changes', () => {
  const now = Date.parse(example.start)
  const billed = { ...example, billing: { checkout: 'test', remote: 'remote' } }
  const suspended = lifecycle(billed, 'suspend', now)
  assert.ok(adminActions(billed, now).includes('assign'))
  assert.ok(!adminActions(suspended, now).includes('assign'))
  assert.ok(!adminActions({ ...billed, upgrade: example.terms }, now).includes('assign'))
  assert.ok(!adminActions(lifecycle(billed, 'cancel', now), now).includes('assign'))
  assert.ok(!adminActions({ ...example, status: 'suspended' }, now).includes('restore'))
  assert.ok(adminActions({ ...example, status: 'free', end: null }, now).includes('assign'))
  assert.deepEqual(adminActions({ ...example, status: 'pending' }, now), ['assign'])
})
