import test from 'node:test'
import assert from 'node:assert/strict'
import { upgradeNow } from '../shared/subscription-account'
import { example } from './subscription-lifecycle.test'
test('upgrade previews compare annualized amounts and defer trials', () => {
  const t = { ...example.terms, interval: 'month' as const, amount: 1100 }
  assert.equal(upgradeNow(example, t), true)
  assert.equal(upgradeNow({ ...example, status: 'trialing' }, t), false)
  assert.equal(upgradeNow(example, { ...t, amount: 900 }), false)
})
