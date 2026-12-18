import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectiveRights, lifecycle } from '../shared/agreement'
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
