import test from 'node:test'
import assert from 'node:assert/strict'
import { recurringMetrics } from '../shared/subscription-admin'
import { example } from './subscription-fixture'

test('annualized minor units separate currencies and exclude trials and free plans', () => {
  const monthly = { ...example, terms: { ...example.terms, interval: 'month' as const, amount: 900 } }
  const usd = { ...monthly, terms: { ...monthly.terms, currency: 'USD' } }
  const result = recurringMetrics(
    [example, monthly, usd, { ...example, status: 'trialing' }, { ...example, status: 'free' }],
    Date.parse(example.start)
  )
  assert.deepEqual(result.revenue, { EUR: 22800, USD: 10800 })
  assert.equal(result.paid, 3)
  assert.equal(result.trials, 1)
})

test('only current trials count and paid interval changes keep current recurring revenue until the boundary', () => {
  const now = Date.parse(example.end!) - 1
  const change = {
    at: example.end!,
    terms: { ...example.terms, interval: 'month' as const, amount: 1500 },
    choices: {}
  }
  const result = recurringMetrics(
    [
      { ...example, scheduled: change },
      { ...example, scheduled: { ...change, terms: null } },
      { ...example, scheduled: { ...change, terms: { ...example.terms, amount: 0, interval: 'free' } } },
      { ...example, status: 'trialing', end: new Date(now).toISOString() }
    ],
    now
  )
  assert.equal(result.trials, 0)
  assert.equal(result.renewals, 1)
  assert.deepEqual(result.revenue, { EUR: 12000 })
})
