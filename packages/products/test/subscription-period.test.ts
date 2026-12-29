import test from 'node:test'
import assert from 'node:assert/strict'
import { periodEnd, subscriptionRate, upgradeTotal } from '../shared/subscription-period'

test('monthly and annual periods keep the anniversary including leap years', () => {
  const feb = periodEnd('2028-01-31T12:15:00Z', 'month', 31)
  assert.equal(feb, '2028-02-29T12:15:00.000Z')
  assert.equal(periodEnd(feb, 'month', 31), '2028-03-31T12:15:00.000Z')
  assert.equal(periodEnd(feb, 'year', 29), '2029-02-28T12:15:00.000Z')
})

test('only apply the invoice default domestically and require explicit rates abroad', () => {
  const sender = { country: 'NL', defaultVatRateBasisPoints: 2100 }
  assert.equal(subscriptionRate('NL', sender), 2100)
  assert.equal(subscriptionRate('DE', sender), undefined)
  assert.equal(subscriptionRate('DE', sender, '{"DE":1900}'), 1900)
  assert.equal(subscriptionRate('GB', sender, '{"GB":0}'), 0)
  assert.equal(subscriptionRate('DE', sender, '{"DE":-3}'), undefined)
})

test('a same-term upgrade charges the remaining price difference rounded once', () => {
  const start = '2027-04-01T00:00:00Z',
    end = '2027-05-01T00:00:00Z',
    at = Date.parse('2027-04-16T00:00:00Z')
  assert.equal(upgradeTotal(1500, 3900, start, end, at), 1200)
  assert.equal(upgradeTotal(1501, 3900, start, end, at), 1200)
  assert.equal(upgradeTotal(1500, 3900, start, end, Date.parse(start)), 2400)
  assert.equal(upgradeTotal(1500, 3900, start, end, Date.parse(end)), 0)
})
