import assert from 'node:assert/strict'
import test from 'node:test'
import { stripeAddress } from '../server/utils/subscription-customer'

test('subscription checkout reads the confirmed country and Dutch billing address', () => {
  const expected = { line1: 'Teststraat 10', postal_code: '1234 AB', city: 'Den Haag', country: 'NL' }
  assert.deepEqual(stripeAddress('Teststraat 10, 1234 AB Den Haag\nNL'), expected)
  assert.deepEqual(stripeAddress('Teststraat 10\r\n1234ab Den Haag\r\nNL'), expected)
  assert.deepEqual(stripeAddress('Example Street 1\nBerlin\nDE'), {
    line1: 'Example Street 1',
    line2: 'Berlin',
    country: 'DE'
  })
})

test('incomplete profiles leave country collection to Stripe', () => {
  for (const address of ['', 'NL', 'Teststraat 10, 1234 AB Amsterdam', 'Unknown\nZZ']) {
    assert.equal(stripeAddress(address), undefined)
  }
})
