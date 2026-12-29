import assert from 'node:assert/strict'
import test from 'node:test'
import { nextPaymentAttempt, recoveryNotice, retryableDecline } from '../shared/subscription-recovery'
import { example } from './subscription-fixture'

const due = example.end!
const at = (days: number) => Date.parse(due) + days * 86400000
const graceEnd = new Date(at(7)).toISOString()
const failed = { ...example, status: 'past_due' as const, graceEnd }

test('only temporary card failures qualify for automatic retries', () => {
  assert.ok(retryableDecline({ decline_code: 'insufficient_funds' }))
  assert.ok(retryableDecline({ decline_code: 'generic_decline', advice_code: 'try_again_later' }))
  assert.equal(retryableDecline({ decline_code: 'generic_decline', advice_code: 'do_not_try_again' }), false)
  for (const decline_code of ['authentication_required', 'lost_card', 'stolen_card', 'expired_card', 'unknown']) {
    assert.equal(retryableDecline({ decline_code }), false)
  }
  assert.equal(retryableDecline(null), false)
})

test('outages skip missed attempts and the grace deadline excludes new payments', () => {
  assert.equal(nextPaymentAttempt([2, 4], due, graceEnd, at(0)), new Date(at(2)).toISOString())
  assert.equal(nextPaymentAttempt([2, 4], due, graceEnd, at(3)), new Date(at(4)).toISOString())
  assert.equal(nextPaymentAttempt([2, 4, 7], due, graceEnd, at(4)), undefined)
  assert.equal(nextPaymentAttempt([], due, graceEnd, at(0)), undefined)
})

test('only the most recent reminder is due, and no reminder survives payment or a manual suspension', () => {
  assert.equal(recoveryNotice(failed, at(0))?.kind, 'failure')
  assert.equal(recoveryNotice(failed, at(5))?.kind, 'reminder')
  assert.equal(recoveryNotice(failed, at(6))?.kind, 'final')
  assert.equal(recoveryNotice(failed, at(7)), undefined)
  assert.equal(recoveryNotice({ ...failed, status: 'suspended' }, at(7))?.kind, 'suspended')
  assert.equal(recoveryNotice({ ...failed, status: 'suspended', suspendedFrom: 'past_due' }, at(7)), undefined)
  assert.equal(recoveryNotice(example, at(4)), undefined)
})
