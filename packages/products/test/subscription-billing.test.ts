import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesPrice, settlement } from '../shared/subscription-billing'
import { example } from './subscription-fixture'

test('a checkout redirect cannot settle or extend an agreement', () => {
  const pending = { ...example, status: 'pending' as const, end: null }
  const now = Date.parse(example.start)
  assert.equal(settlement(pending, 'active', false, example.start, example.end!, now).status, 'pending')
  const settled = settlement(pending, 'active', true, example.start, example.end!, now)
  assert.equal(settled.status, 'active')
  assert.deepEqual(settlement(settled, 'active', true, example.start, example.end!, now), settled)
  assert.equal(
    matchesPrice(example.terms, { currency: 'eur', unit_amount: 12000, recurring: { interval: 'month' } }),
    false
  )
  const failed = settlement(settled, 'past_due', false, example.end!, example.end!, Date.parse(example.end!))
  assert.equal(failed.status, 'past_due')
  const suspended = settlement(failed, 'past_due', false, example.end!, example.end!, Date.parse(failed.graceEnd!))
  assert.equal(suspended.status, 'suspended')
  assert.equal(settlement(suspended, 'active', true, example.start, example.end!, now).status, 'active')
})

test('provider prices must match both billing frequency and tax behavior', () => {
  const price = {
    currency: 'eur',
    unit_amount: 12000,
    recurring: { interval: 'year', interval_count: 1 },
    tax_behavior: 'inclusive'
  }
  assert.equal(matchesPrice(example.terms, price), true)
  assert.equal(matchesPrice(example.terms, { ...price, recurring: { ...price.recurring, interval_count: 2 } }), false)
  assert.equal(matchesPrice(example.terms, { ...price, tax_behavior: 'exclusive' }), false)
})
