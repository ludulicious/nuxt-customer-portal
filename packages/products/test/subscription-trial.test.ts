import test from 'node:test'
import assert from 'node:assert/strict'
import { trialCharge, trialReminder, trialLength } from '../shared/subscription-trial'
import { example } from './subscription-fixture'

test('trial eligibility survives retries and reminders stop at the deadline', () => {
  const now = Date.parse(example.start)
  for (const days of [0, 7, 31]) {
    const terms = { ...example.terms, trialDays: days, reminderDays: days ? 2 : 0 }
    assert.equal(trialLength(terms), days)
    assert.equal(trialLength(terms, { ...example, trialUsed: true }), 0)
    const end = now + days * 86400000
    const data = { ...example, terms, status: 'trialing' as const, end: new Date(end).toISOString() }
    assert.equal(trialReminder(data, end - 2 * 86400000), days > 0)
    assert.equal(trialReminder(data, end), false)
    assert.equal(trialReminder({ ...data, scheduled: { at: data.end, terms: null, choices: {} } }, end - 1), false)
  }
})

test('a scheduled paid change uses the agreed first charge while cancellation and free fallback stay silent', () => {
  const trial = { ...example, status: 'trialing' as const, terms: { ...example.terms, trialDays: 31, reminderDays: 3 } }
  const change = { at: example.end!, choices: {}, terms: { ...example.terms, amount: 3000 } }
  const now = Date.parse(example.end!) - 1
  assert.equal(trialReminder({ ...trial, scheduled: change }, now), true)
  assert.equal(trialCharge({ ...trial, scheduled: change })?.amount, 3000)
  assert.equal(
    trialReminder({ ...trial, scheduled: { ...change, terms: { ...change.terms, interval: 'free', amount: 0 } } }, now),
    false
  )
  assert.equal(trialReminder({ ...trial, scheduled: { ...change, terms: null } }, now), false)
})
