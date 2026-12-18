import test from 'node:test'
import assert from 'node:assert/strict'
import { recurringMetrics } from '../shared/subscription-admin'
import { example } from './subscription-lifecycle.test'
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
