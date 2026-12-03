import { z } from 'zod'
import type { Locale } from './types'
import type { CheckoutAppearance } from './checkout-appearance'
import type { MarkdownStyle } from './markdown-style'

const localized = (max: number) => {
  const value = z.string().trim().max(max)
  return z.object({ en: value, nl: value })
}
const id = z.uuid()
const questionBase = {
  id,
  label: localized(2000),
  required: z.boolean()
}
const uniqueIds = (items: { id: string }[]) => new Set(items.map((item) => item.id)).size === items.length
const questionOptions = z
  .array(z.object({ id, label: localized(160) }))
  .min(2)
  .max(20)
  .refine(uniqueIds)
const sliderBound = z.int().min(-1_000_000).max(1_000_000)
const sliderScale = z
  .object({ min: sliderBound, max: sliderBound, step: z.int().positive() })
  .superRefine((scale, ctx) => {
    if (scale.max <= scale.min) {
      ctx.addIssue({ code: 'custom', path: ['max'], message: 'Slider maximum must exceed the minimum' })
    } else if ((scale.max - scale.min) % scale.step !== 0) {
      ctx.addIssue({ code: 'custom', path: ['step'], message: 'Slider step must divide the range' })
    }
  })
export const checkoutQuestionTypes = ['short', 'long', 'choice', 'checkbox', 'slider', 'multiple', 'marketing'] as const
export const maxCheckoutQuestions = 40

const checkoutQuestions = z
  .array(
    z.discriminatedUnion('type', [
      z.object({ ...questionBase, type: z.literal('short') }),
      z.object({ ...questionBase, type: z.literal('long') }),
      z.object({ ...questionBase, type: z.literal('checkbox') }),
      z.object({ ...questionBase, type: z.literal('slider'), scale: sliderScale }),
      z.object({ ...questionBase, type: z.literal('choice'), options: questionOptions }),
      z.object({ ...questionBase, type: z.literal('multiple'), options: questionOptions }),
      z.object({
        ...questionBase,
        type: z.literal('marketing'),
        required: z.literal(false),
        segmentId: id.nullable(),
        purposeId: id.nullish()
      })
    ])
  )
  .max(maxCheckoutQuestions)
  .refine(uniqueIds)

export const checkoutFormPreviewSchema = z.object({
  locale: z.enum(['en', 'nl']),
  questions: checkoutQuestions
})

export const checkoutFormSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    questions: checkoutQuestions
  })
  .refine((value) => value.questions.length, {
    path: ['questions'],
    message: 'Add a question'
  })

export function checkoutFormSchemaFor(languages: readonly Locale[]) {
  return checkoutFormSchema.superRefine((form, ctx) => {
    for (const language of languages) {
      function requireText(value: string, path: PropertyKey[]) {
        if (!value) {
          ctx.addIssue({ code: 'custom', path: [...path, language], message: 'required' })
        }
      }
      form.questions.forEach((question, index) => {
        requireText(question.label[language], ['questions', index, 'label'])
        if (question.type === 'choice' || question.type === 'multiple') {
          question.options.forEach((option, optionIndex) => {
            requireText(option.label[language], ['questions', index, 'options', optionIndex, 'label'])
          })
        }
      })
    }
  })
}

export const checkoutFormListSchema = z.object({
  search: z.string().trim().max(120).default(''),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  sortBy: z.enum(['name', 'updatedAt']).default('name'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(100000).default(1)
})
export const defaultCheckoutFormSchema = z.object({ checkoutFormId: id.nullable() })
export const offerCheckoutFormSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('inherit') }),
  z.object({ mode: z.literal('none') }),
  z.object({ mode: z.literal('replace'), formId: id })
])
const checkoutAnswer = z.union([z.string().trim().max(3000), z.boolean(), z.int(), z.array(id).max(20)])
export const checkoutFormSubmissionSchema = z.object({
  revision: z.string().max(100),
  answers: z.record(id, checkoutAnswer).refine((answers) => Object.keys(answers).length <= maxCheckoutQuestions)
})

export type CheckoutFormInput = z.infer<typeof checkoutFormSchema>
export type CheckoutFormPreviewInput = z.infer<typeof checkoutFormPreviewSchema>
export type CheckoutQuestion = CheckoutFormInput['questions'][number]
export type CheckoutAnswer = z.infer<typeof checkoutAnswer>
export type OfferCheckoutForm = z.infer<typeof offerCheckoutFormSchema>
export type CheckoutFormSubmission = z.infer<typeof checkoutFormSubmissionSchema>
export type CheckoutForm = CheckoutFormInput & { id: string; revision: number; archived: boolean }
export type CheckoutFormOption = Pick<CheckoutForm, 'id' | 'name'>
export type CheckoutPurposeLabel = { id: string; label: Record<Locale, string> }
export interface CheckoutMarketingOptions {
  segments: CheckoutFormOption[]
  purposes: CheckoutFormOption[]
  workflows: (CheckoutFormOption & { purposeId: string | null })[]
}
export type PublicCheckoutQuestion = {
  id: string
  label: string
  labelHtml?: string
  required: boolean
} & (
  | { type: 'short' | 'long' | 'checkbox' }
  | { type: 'marketing'; purposeLabel?: string }
  | { type: 'choice' | 'multiple'; options: { id: string; label: string }[] }
  | { type: 'slider'; scale: z.infer<typeof sliderScale> }
)
export interface PublicCheckoutForm {
  revision: string
  questions: PublicCheckoutQuestion[]
}
export type CheckoutFormPreview = Omit<PublicCheckoutForm, 'revision'> & {
  appearance: CheckoutAppearance
  markdownStyle: MarkdownStyle
}
interface ConsentEvidence {
  wording: string
  at: string
  segmentId: string | null
}
export interface CheckoutConsent extends ConsentEvidence {
  purposeId?: string | null
  purposeLabel?: string
  questionId: string
  workflowIds: string[]
}
export interface CheckoutFormSnapshot {
  formId: string
  revision: string
  name: string
  answers: { questionId: string; label: string; labelHtml?: string; value: CheckoutAnswer }[]
  consent?: CheckoutConsent[] | (ConsentEvidence & { workflowId: string | null })
}

export function checkoutConsents(snapshot?: CheckoutFormSnapshot): CheckoutConsent[] {
  const consent = snapshot?.consent
  if (!consent || Array.isArray(consent)) {
    return consent ?? []
  }
  const { workflowId, ...evidence } = consent
  return [{ ...evidence, questionId: '', workflowIds: workflowId ? [workflowId] : [] }]
}

export function checkoutFormId(defaultId?: string | null, offer?: OfferCheckoutForm) {
  switch (offer?.mode) {
    case 'none':
      return null
    case 'replace':
      return offer.formId
    default:
      return defaultId ?? null
  }
}

export function checkoutAnswerSchema(form?: PublicCheckoutForm, errors?: { required: string; invalid: string }) {
  const shape: Record<string, z.ZodType<CheckoutAnswer | undefined>> = {}
  const required = errors?.required ?? 'Answer this question'
  const invalid = errors?.invalid ?? 'Enter a valid answer'
  for (const question of form?.questions ?? []) {
    switch (question.type) {
      case 'marketing':
        shape[question.id] = z.boolean({ error: invalid }).optional()
        break
      case 'checkbox':
        shape[question.id] = z
          .boolean({ error: invalid })
          .refine((checked) => checked || !question.required, { message: required })
          .prefault(false)
        break
      case 'slider': {
        const { min, max, step } = question.scale
        const slider = z
          .int({ error: (issue) => (issue.input === undefined ? required : invalid) })
          .refine((value) => value >= min && value <= max && (value - min) % step === 0, { message: invalid })
        shape[question.id] = question.required ? slider : slider.optional()
        break
      }
      case 'multiple': {
        const optionIds = new Set(question.options.map(({ id }) => id))
        shape[question.id] = z
          .array(z.string({ error: invalid }), { error: invalid })
          .max(20, invalid)
          .superRefine((values, ctx) => {
            if (!values.length && question.required) {
              ctx.addIssue({ code: 'custom', message: required })
            } else if (new Set(values).size !== values.length || values.some((value) => !optionIds.has(value))) {
              ctx.addIssue({ code: 'custom', message: invalid })
            }
          })
          .prefault([])
        break
      }
      default:
        shape[question.id] = z
          .string({ error: invalid })
          .trim()
          .superRefine((answer, ctx) => {
            if (!answer && question.required) {
              ctx.addIssue({ code: 'custom', message: required })
            } else if (
              answer.length > (question.type === 'short' ? 300 : 3000) ||
              (answer && question.type === 'choice' && !question.options.some((option) => option.id === answer))
            ) {
              ctx.addIssue({ code: 'custom', message: invalid })
            }
          })
          .prefault('')
    }
  }
  return z.strictObject(shape)
}
