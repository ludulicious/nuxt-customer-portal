import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkoutAnswerSchema,
  checkoutFormId,
  checkoutFormSchema,
  checkoutFormSchemaFor
} from '../shared/checkout-forms'
import { effectivePricing } from '../shared/offers'
import type { Product } from '../shared/types'

const id = '049c8178-cf54-4596-9665-3e89f86c951e'
const option = '07e4d613-ec4b-41b8-a084-f46859fe4549'
const form = {
  revision: 'one:1:en:0',
  questions: [
    { id, label: 'Which topic?', type: 'choice' as const, required: true, options: [{ id: option, label: 'Planning' }] }
  ]
}

test('checkout rejects missing required answers and unknown question and option IDs', () => {
  const schema = checkoutAnswerSchema(form)
  assert.equal(schema.safeParse({}).success, false)
  assert.equal(schema.safeParse({ [id]: 'Planning' }).success, false)
  assert.equal(schema.safeParse({ [id]: option, [option]: 'stray' }).success, false)
  assert.deepEqual(schema.parse({ [id]: option }), { [id]: option })
  assert.deepEqual(
    checkoutAnswerSchema({ ...form, questions: [{ ...form.questions[0]!, required: false }] }).parse({}),
    { [id]: '' }
  )
})
test('an offer uses its own checkout form, can suppress it, and reverts to the default after expiry', () => {
  const product = {
    checkoutFormId: id,
    prices: [{ id: 'regular', currency: 'EUR', amount: 1000, taxBehavior: 'inclusive' }],
    offers: [
      {
        id: 'offer',
        enabled: true,
        archived: false,
        isFree: true,
        startsAt: '2026-01-10T12:00:00Z',
        endsAt: '2026-01-11T12:00:00Z',
        checkoutForm: { mode: 'replace', formId: option },
        prices: [{ id: 'free', currency: 'EUR', amount: 0, taxBehavior: 'inclusive' }]
      }
    ]
  } as Product
  const resolve = (at: string) => {
    const price = effectivePricing(product, new Date(at)).prices[0]!
    return checkoutFormId(
      product.checkoutFormId,
      product.offers?.find((offer) => price.offer?.id === offer.id)?.checkoutForm
    )
  }
  assert.equal(resolve('2026-01-10T11:59:59Z'), id)
  assert.equal(resolve('2026-01-10T12:00:00Z'), option)
  assert.equal(resolve('2026-01-11T12:00:00Z'), id)
  assert.equal(checkoutFormId(id, { mode: 'none' }), null)
  assert.equal(checkoutFormId(id, { mode: 'inherit' }), id)
})
test('a form needs localized questions or a marketing opt-in with a valid destination', () => {
  const base = { name: 'Guide', questions: [], marketing: null }
  assert.equal(checkoutFormSchema.safeParse(base).success, false)
  const localized = { en: 'Email me offers', nl: 'Stuur mij aanbiedingen' }
  assert.equal(
    checkoutFormSchema.safeParse({ ...base, marketing: { wording: localized, segmentId: null, workflowId: null } })
      .success,
    false
  )
  assert.equal(
    checkoutFormSchema.safeParse({ ...base, marketing: { wording: localized, segmentId: id, workflowId: null } })
      .success,
    true
  )
})

test('checkout forms require translated text only for enabled store languages', () => {
  const draft = {
    name: 'Guide',
    questions: [{ id, type: 'short', required: true, label: { en: 'Which topic?', nl: '' } }],
    marketing: null
  }
  assert.equal(checkoutFormSchemaFor(['en']).safeParse(draft).success, true)
  const bilingual = checkoutFormSchemaFor(['en', 'nl']).safeParse(draft)
  assert.equal(bilingual.success, false)
  assert.deepEqual(bilingual.error?.issues[0]?.path, ['questions', 0, 'label', 'nl'])
})
