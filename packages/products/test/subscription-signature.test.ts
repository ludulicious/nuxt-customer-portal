import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'

test('Stripe signatures bind the original invoice event body', () => {
  const stripe = new Stripe('sk_test_fixture')
  const secret = 'whsec_fixture'
  const payload = JSON.stringify({
    id: 'evt_fixture',
    type: 'invoice.paid',
    livemode: false,
    data: { object: { id: 'in_fixture' } }
  })
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret })
  assert.equal(stripe.webhooks.constructEvent(payload, signature, secret).id, 'evt_fixture')
  assert.throws(() => stripe.webhooks.constructEvent(payload + ' ', signature, secret))
  assert.throws(() => stripe.webhooks.constructEvent(payload, signature, 'incorrect'))
})
