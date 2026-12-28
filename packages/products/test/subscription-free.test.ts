import test from 'node:test'
import assert from 'node:assert/strict'
import { applyBoundary, freeAgreement } from '../shared/agreement'
import { example } from './subscription-fixture'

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

test('paid cancellation applies only a compatible free snapshot, or ends without fallback', () => {
  const end = Date.parse(example.end!)
  const terms = { ...example.terms, interval: 'free' as const, amount: 0, rights: ['basic'] }
  const scheduled = { at: example.end!, terms, choices: { workspace: 'one' } }
  const paid = { ...example, scheduled }
  assert.equal(applyBoundary(paid, end - 1), null)
  const free = applyBoundary(paid, end)!
  assert.deepEqual(free.terms.rights, ['basic'])
  assert.equal(free.start, new Date(end).toISOString())
  assert.equal(applyBoundary(free, end), null)
  assert.equal(applyBoundary({ ...paid, scheduled: { ...scheduled, terms: null } }, end)?.status, 'cancelled')
  for (const invalid of [{ family: 'other' }, { trialDays: 1 }, { fallback: 'recursive' }, { amount: 10 }]) {
    assert.throws(() => freeAgreement(paid, { ...terms, ...invalid }, end))
  }
})
