import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkoutAnswerSchema,
  checkoutFormId,
  checkoutFormPreviewSchema,
  checkoutFormSchema,
  checkoutFormSchemaFor,
  checkoutFormSubmissionSchema,
  type PublicCheckoutForm
} from '../shared/checkout-forms'
import { captureCheckoutForm, renderCheckoutQuestions } from '../server/utils/checkout-forms'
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
test('marketing questions are optional and capture consent only for affirmative answers', () => {
  const base = { name: 'Guide', questions: [] }
  assert.equal(checkoutFormSchema.safeParse(base).success, false)
  const label = { en: 'Email me offers', nl: 'Stuur mij aanbiedingen' }
  const question = { id, label, type: 'marketing', required: false, segmentId: null, purposeId: id } as const
  const draft = checkoutFormSchemaFor(['en', 'nl']).parse({
    ...base,
    questions: [question, { ...question, id: option }]
  })
  assert.equal(checkoutFormSchema.safeParse({ ...base, questions: [{ ...question, required: true }] }).success, false)
  const topic = { id, label: { en: 'Product offers', nl: 'Productaanbiedingen' } }
  const publicForm = { revision: 'form:1:nl:1', questions: renderCheckoutQuestions(draft.questions, 'nl', [topic]) }
  const resolved = {
    form: { ...draft, id, revision: 1, archived: false },
    publicForm,
    workflowMatches: [
      { questionId: id, workflowId: 'welcome', purposeId: id },
      { questionId: id, workflowId: 'guide', purposeId: id },
      { questionId: id, workflowId: 'other', purposeId: option }
    ]
  }
  const at = new Date('2026-01-01T12:00:00Z')
  const submission = { revision: publicForm.revision, answers: { [id]: true, [option]: false } }
  assert.deepEqual(captureCheckoutForm(resolved, submission, at)?.consent, [
    {
      questionId: id,
      wording: label.nl,
      purposeId: id,
      purposeLabel: topic.label.nl,
      at: at.toISOString(),
      segmentId: null,
      workflowIds: ['welcome', 'guide']
    }
  ])
  assert.equal(captureCheckoutForm(resolved, { ...submission, answers: {} })?.consent, undefined)
  assert.equal(captureCheckoutForm(resolved, { ...submission, answers: { [id]: false } })?.consent, undefined)
  assert.throws(() => captureCheckoutForm(resolved, { ...submission, answers: { [id]: 'true' } }), { statusCode: 400 })
})

test('checkout forms require translated text only for enabled store languages', () => {
  const draft = {
    name: 'Guide',
    questions: [{ id, type: 'short', required: true, label: { en: 'Which topic?', nl: '' } }]
  }
  assert.equal(checkoutFormSchemaFor(['en']).safeParse(draft).success, true)
  const bilingual = checkoutFormSchemaFor(['en', 'nl']).safeParse(draft)
  assert.equal(bilingual.success, false)
  assert.deepEqual(bilingual.error?.issues[0]?.path, ['questions', 0, 'label', 'nl'])
})

test('checkout preview renders safe Markdown and localized choices from an unsaved draft', () => {
  const draft = checkoutFormPreviewSchema.parse({
    locale: 'nl',
    questions: [
      {
        id,
        required: true,
        type: 'multiple',
        label: { en: '**Which topics?**', nl: '**Welke onderwerpen?** <script>ignored()</script>' },
        options: [
          { id: option, label: { en: 'Planning', nl: 'Plannen' } },
          { id: '6cae74d6-745a-4df4-8275-9b7053a69f30', label: { en: 'Writing', nl: '' } }
        ]
      }
    ]
  })
  const [dutch] = renderCheckoutQuestions(draft.questions, draft.locale)
  assert.ok(dutch?.type === 'multiple')
  assert.ok(dutch.required)
  assert.match(dutch.labelHtml ?? '', /<strong>Welke onderwerpen\?<\/strong>/)
  assert.doesNotMatch(dutch.labelHtml ?? '', /script|ignored/)
  assert.deepEqual(
    dutch.options.map(({ label }) => label),
    ['Plannen', 'Writing']
  )
  const [english] = renderCheckoutQuestions(draft.questions, 'en')
  assert.match(english?.labelHtml ?? '', /<strong>Which topics\?<\/strong>/)
})

test('required checkboxes must be checked and optional checkboxes retain a false response', () => {
  const question = { id, type: 'checkbox' as const, label: 'Do you want help?', required: true }
  const schema = checkoutAnswerSchema({ ...form, questions: [question] })
  assert.equal(schema.safeParse({}).success, false)
  assert.equal(schema.safeParse({ [id]: false }).success, false)
  assert.equal(schema.safeParse({ [id]: 'true' }).success, false)
  assert.deepEqual(schema.parse({ [id]: true }), { [id]: true })
  assert.deepEqual(checkoutAnswerSchema({ ...form, questions: [{ ...question, required: false }] }).parse({}), {
    [id]: false
  })
})

test('sliders accept only explicit values in their configured range and step', () => {
  const question = {
    id,
    type: 'slider' as const,
    label: 'How confident are you?',
    required: true,
    scale: { min: 0, max: 10, step: 2 }
  }
  const schema = checkoutAnswerSchema({ ...form, questions: [question] })
  assert.equal(schema.safeParse({}).success, false)
  for (const value of [-2, 1, 2.5, 11, '4']) {
    assert.equal(schema.safeParse({ [id]: value }).success, false)
  }
  assert.deepEqual(schema.parse({ [id]: 0 }), { [id]: 0 })
  assert.deepEqual(schema.parse({ [id]: 10 }), { [id]: 10 })
  assert.equal(
    checkoutAnswerSchema({ ...form, questions: [{ ...question, required: false }] }).parse({})[id],
    undefined
  )

  const input = { name: 'Scale', questions: [{ ...question, label: { en: 'Score', nl: 'Score' } }] }
  assert.equal(checkoutFormSchemaFor(['en', 'nl']).safeParse(input).success, true)
  for (const scale of [
    { min: 10, max: 0, step: 1 },
    { min: 0, max: 10, step: 3 },
    { min: 0, max: 10, step: 0 }
  ]) {
    assert.equal(
      checkoutFormSchema.safeParse({ ...input, questions: [{ ...input.questions[0], scale }] }).success,
      false
    )
  }
})

test('multiple select rejects duplicates and unknown options and accepts more than one selection', () => {
  const other = '6cae74d6-745a-4df4-8275-9b7053a69f30'
  const question: PublicCheckoutForm['questions'][number] = {
    id,
    type: 'multiple',
    label: 'Choose your interests',
    required: true,
    options: [
      { id: option, label: 'One' },
      { id: other, label: 'Two' }
    ]
  }
  const schema = checkoutAnswerSchema({ ...form, questions: [question] })
  for (const values of [[], option, [option, option], [id]]) {
    assert.equal(schema.safeParse({ [id]: values }).success, false)
  }
  assert.deepEqual(schema.parse({ [id]: [other, option] }), { [id]: [other, option] })
  assert.deepEqual(checkoutAnswerSchema({ ...form, questions: [{ ...question, required: false }] }).parse({}), {
    [id]: []
  })

  const submission = {
    revision: form.revision,
    answers: { [id]: [option, other], [option]: false, [other]: 0 }
  }
  assert.deepEqual(checkoutFormSubmissionSchema.parse(submission), submission)
})
