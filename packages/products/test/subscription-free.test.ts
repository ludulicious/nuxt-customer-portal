import test from 'node:test'
import assert from 'node:assert/strict'
import { applyBoundary, freeAgreement } from '../shared/agreement'
import { example } from './subscription-lifecycle.test'
test('trial cancellation replaces rights once, retaining trial history', () => {
  const terms = { ...example.terms, amount: 0, interval: 'free' as const, rights: ['basic'] }
  const end = Date.parse(example.end!)
  const trial = {
    ...example,
    trialUsed: true,
    status: 'trialing' as const,
    scheduled: { at: example.end!, terms, choices: {} }
  }
  assert.equal(applyBoundary(trial, end - 1), null)
  const free = applyBoundary(trial, end)!
  assert.equal(free.end, null)
  assert.equal(free.trialUsed, true)
  assert.equal(free.status, 'free')
  assert.equal(applyBoundary(free, end + 1), null)
  assert.throws(() => freeAgreement(free, example.terms, end))
})
