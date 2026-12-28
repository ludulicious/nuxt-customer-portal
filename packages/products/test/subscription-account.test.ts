import test from 'node:test'
import assert from 'node:assert/strict'
import { nextCharge, upgradeNow } from '../shared/subscription-account'
import { example } from './subscription-fixture'

test('upgrade previews compare annualized amounts and defer trials', () => {
  const t = { ...example.terms, interval: 'month' as const, amount: 1100 }
  assert.equal(upgradeNow(example, t), true)
  assert.equal(upgradeNow({ ...example, status: 'trialing' }, t), false)
  assert.equal(upgradeNow(example, { ...t, amount: 900 }), false)
})

test('next charge reflects scheduled changes, trial conversion and termination', () => {
  const once = { ...example, terms: { ...example.terms, renew: false } }
  assert.equal(nextCharge(once), null)
  assert.equal(nextCharge({ ...once, status: 'trialing' }), once.terms)
  assert.equal(nextCharge(example), example.terms)
  assert.equal(nextCharge({ ...example, status: 'suspended' }), null)
  const scheduled = { at: example.end!, choices: {}, terms: { ...example.terms, amount: 9500 } }
  assert.equal(nextCharge({ ...example, scheduled })?.amount, 9500)
  assert.equal(nextCharge({ ...example, scheduled: { ...scheduled, terms: null } }), null)
  assert.equal(
    nextCharge({ ...example, scheduled: { ...scheduled, terms: { ...scheduled.terms, interval: 'free' } } }),
    null
  )
})
