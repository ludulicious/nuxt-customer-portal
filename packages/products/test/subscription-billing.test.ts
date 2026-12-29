import test from 'node:test'
import assert from 'node:assert/strict'
import { settlement, upgradeDescription } from '../shared/subscription-billing'
import { example } from './subscription-fixture'

test('upgrade invoices explain the price difference in the billing language', () => {
  assert.equal(
    upgradeDescription('Starter', 'Professional', 'nl'),
    'Upgrade van Starter naar Professional – prijsverschil voor de resterende abonnementsperiode'
  )
  assert.equal(
    upgradeDescription('Starter', 'Professional', 'en'),
    'Upgrade from Starter to Professional – price difference for the rest of the billing period'
  )
})

test('a checkout redirect cannot settle or extend an agreement', () => {
  const pending = { ...example, status: 'pending' as const, end: null }
  const now = Date.parse(example.start)
  assert.equal(settlement(pending, 'active', false, example.start, example.end!, now).status, 'pending')
  const settled = settlement(pending, 'active', true, example.start, example.end!, now)
  assert.equal(settled.status, 'active')
  assert.deepEqual(settlement(settled, 'active', true, example.start, example.end!, now), settled)
  const failed = settlement(settled, 'past_due', false, example.end!, example.end!, Date.parse(example.end!))
  assert.equal(failed.status, 'past_due')
  const suspended = settlement(failed, 'past_due', false, example.end!, example.end!, Date.parse(failed.graceEnd!))
  assert.equal(suspended.status, 'suspended')
  assert.equal(settlement(suspended, 'active', true, example.start, example.end!, now).status, 'active')
})
