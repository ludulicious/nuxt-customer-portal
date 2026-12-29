import test from 'node:test'
import assert from 'node:assert/strict'
import { publicPlans } from '../server/utils/subscription-catalog'
import type { Store } from '../server/utils/access'
import type { Product } from '../shared/types'
import { newPlan } from '../shared/subscriptions'
import { emptyProduct, productContentSchema } from '../shared/validation'

test('descriptions follow the right and language without changing access or invalidating the offer', () => {
  const product = {
    ...emptyProduct(),
    id: 'p',
    status: 'published',
    type: 'subscription',
    subscription: { ...newPlan(), family: 'care', rights: ['support', 'sites:2', 'Priority'] }
  } as Product
  const store = {
    mode: 'sandbox',
    enabled: true,
    online_payment: true,
    default_locale: 'en',
    currencies: ['EUR']
  } as Store
  const read = (locale: 'en' | 'nl') => publicPlans(product, store, locale, 'https://example.test')[0]!
  const original = read('nl')
  product.content.en.title = 'Care'
  product.content.en.rightLabels = [
    { right: 'sites:2', label: 'Manage two websites' },
    { right: 'support', label: 'Get help from our team' },
    { right: 'retired', label: 'Old feature' }
  ]
  product.content.nl.rightLabels = [{ right: 'sites:2', label: ' Beheer twee websites ' }]
  product.content = productContentSchema.parse(product).content
  const translated = read('nl')
  assert.deepEqual(translated.benefits, ['Get help from our team', 'Beheer twee websites', 'Priority'])
  assert.deepEqual(read('en').benefits, ['Get help from our team', 'Manage two websites', 'Priority'])
  assert.deepEqual(translated.rights, original.rights)
  assert.equal(translated.purchaseUrl, original.purchaseUrl)
  assert.equal(JSON.stringify(translated).includes('Old feature'), false)
  product.content.nl.rightLabels![0]!.label = 'x'.repeat(201)
  assert.equal(productContentSchema.safeParse(product).success, false)
})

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
    slug: 'annual-care',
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
  const handoff = new URL(read()[1]!.purchaseUrl)
  assert.equal(handoff.searchParams.get('locale'), 'nl')
  assert.equal(handoff.searchParams.get('plan'), p.id)
  assert.equal(handoff.searchParams.get('version'), read()[1]!.version)
  assert.equal(handoff.pathname, '/store/checkout/annual-care')
  store.online_payment = false
  assert.deepEqual(read(), [])
  p.isFree = true
  assert.equal(read()[0]?.interval, 'free')
  store.online_payment = true
  p.isFree = false
  p.status = 'draft'
  assert.deepEqual(read(), [])
  p.status = 'published'
  store.enabled = false
  assert.deepEqual(read(), [])
})
