import test from 'node:test'
import assert from 'node:assert/strict'
import { changePlans, nextCharge, upgradeNow, type AccountPlan } from '../shared/subscription-account'
import { example } from './subscription-fixture'

test('only a more expensive plan in the current currency and period upgrades immediately', () => {
  const higher = { ...example.terms, amount: 15000 }
  assert.equal(upgradeNow(example, higher), true)
  assert.equal(upgradeNow({ ...example, status: 'trialing' }, higher), false)
  assert.equal(upgradeNow(example, { ...higher, amount: 9000 }), false)
  assert.equal(upgradeNow(example, { ...higher, interval: 'month' }), false)
  assert.equal(upgradeNow(example, { ...higher, currency: 'USD' }), false)
})

test('plan changes keep the agreed price, family and currency, including a currency-neutral free tier', () => {
  const subscription: AccountPlan = {
    family: example.terms.family,
    data: example,
    awaitingPayment: false,
    failed: false,
    revision: 1,
    benefits: [],
    invoices: [],
    rights: [],
    usage: [],
    canPay: true
  }
  const starter = { ...example.terms, productId: 'starter', version: '2', amount: 6000 }
  const free = { ...starter, interval: 'free' as const, amount: 0, currency: 'USD', productId: 'free' }
  const plans = [
    starter,
    free,
    { ...starter, currency: 'USD' },
    { ...starter, family: 'other' },
    { ...example.terms, amount: 15000, version: '3' }
  ]
  assert.deepEqual(changePlans(subscription, plans), [example.terms, starter, free])
  assert.deepEqual(changePlans({ ...subscription, awaitingPayment: true }, plans), [])
  assert.deepEqual(
    changePlans(
      { ...subscription, data: { ...example, scheduled: { at: example.end!, choices: {}, terms: starter } } },
      plans
    ),
    []
  )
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
