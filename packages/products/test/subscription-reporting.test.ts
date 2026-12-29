import test from 'node:test'
import assert from 'node:assert/strict'
import { recurringMetrics } from '../shared/subscription-admin'
import { projectedDates, renewalFilters } from '../shared/subscription-renewals'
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
    terms: { ...example.terms, title: 'Monthly plan', interval: 'month' as const, amount: 1500 },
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
  assert.deepEqual(result.nextRenewal, { date: example.end, product: 'Monthly plan' })
  assert.deepEqual(result.revenue, { EUR: 12000 })
})

test('renewal dates keep the anchor across February and respect the end of recurrence', () => {
  const jan = '2027-01-29T10:21:38.000Z'
  assert.deepEqual(projectedDates(jan, 'month', 29, true), [
    jan,
    '2027-02-28T10:21:38.000Z',
    '2027-03-29T10:21:38.000Z'
  ])
  assert.deepEqual(
    projectedDates(jan, 'year', 29, true).map((d) => d.slice(0, 10)),
    ['2027-01-29', '2028-01-29', '2029-01-29']
  )
  assert.deepEqual(projectedDates(jan, 'month', 29, false), [jan])
  assert.deepEqual(projectedDates(jan, 'free', null, true), [])
})
test('renewal filters accept a single date but reject reversed ranges and unknown statuses', () => {
  assert.ok(renewalFilters.safeParse({ from: '2027-02-28', through: '2027-02-28' }).success)
  assert.ok(!renewalFilters.safeParse({ from: '2027-03-01', through: '2027-02-28' }).success)
  assert.ok(!renewalFilters.safeParse({ status: 'unknown' }).success)
})

test('overview separates the next paid renewal from the rolling 30 day count', () => {
  const now = Date.parse('2026-12-29T10:21:38.000Z')
  const agency = {
    ...example,
    end: '2027-01-29T10:21:38.000Z',
    terms: { ...example.terms, title: 'Marpos Studio Agency', interval: 'month' as const, amount: 9900 }
  }
  const result = recurringMetrics(
    [
      { ...agency, end: '2027-04-29T10:21:38.000Z' },
      agency,
      { ...agency, status: 'past_due', end: '2026-12-27T10:21:38.000Z' }
    ],
    now
  )
  assert.deepEqual(result.nextRenewal, { date: agency.end, product: agency.terms.title })
  assert.equal(result.renewals, 0)
  assert.equal(result.arrears, 1)
  assert.deepEqual(result.revenue, { EUR: 237600 })
  assert.equal(recurringMetrics([agency], now + 86400000).renewals, 1)
  assert.equal(recurringMetrics([], now).nextRenewal, null)
})
