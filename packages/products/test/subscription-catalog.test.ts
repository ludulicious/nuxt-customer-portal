import test from 'node:test'
import assert from 'node:assert/strict'
import { publicPlans } from '../server/utils/subscription-catalog'
import type { Store } from '../server/utils/access'
import type { Product } from '../shared/types'
import { newPlan } from '../shared/subscriptions'
import { emptyProduct } from '../shared/validation'

test('the external catalog projects only public values and pins each amount', () => {
  const store = {
    mode: 'sandbox',
    enabled: true,
    online_payment: true,
    default_locale: 'en',
    currencies: ['EUR']
  } as Store
  const p = {
    ...emptyProduct(),
    id: 'p',
    status: 'published',
    type: 'subscription',
    subscription: { ...newPlan(), family: 'x', intervals: 'both', annual: { EUR: 9900 }, options: { key: 'private' } }
  } as Product
  const read = () => publicPlans(p, store, 'nl', 'https://example.test')
  const result = read()
  assert.equal(result.length, 2)
  assert.equal(JSON.stringify(result).includes('private'), false)
  assert.notEqual(result[0]!.version, result[1]!.version)
  p.subscription!.annual.EUR = 10000
  assert.notEqual(read()[1]!.version, result[1]!.version)
  assert.equal(publicPlans(p, store, 'en', 'https://example.test', 'USD').length, 0)
  p.status = 'draft'
  assert.deepEqual(read(), [])
  p.status = 'published'
  store.enabled = false
  assert.deepEqual(read(), [])
})
