import { z } from 'zod'
import type { Locale } from './types'

const localized = (max: number) => {
  const value = z.string().trim().max(max)
  return z.object({ en: value, nl: value })
}
const id = z.uuid()
const questionBase = {
  id,
  label: localized(250),
  required: z.boolean()
}
const uniqueIds = (items: { id: string }[]) => new Set(items.map((item) => item.id)).size === items.length

export const checkoutFormSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    questions: z
      .array(
        z.discriminatedUnion('type', [
          z.object({ ...questionBase, type: z.literal('short') }),
          z.object({ ...questionBase, type: z.literal('long') }),
          z.object({
            ...questionBase,
            type: z.literal('choice'),
            options: z
              .array(z.object({ id, label: localized(160) }))
              .min(2)
              .max(20)
              .refine(uniqueIds)
          })
        ])
      )
      .max(20)
      .refine(uniqueIds),
    marketing: z
      .object({ wording: localized(500), segmentId: id.nullable(), workflowId: id.nullable() })
      .refine((value) => value.segmentId || value.workflowId, {
        path: ['segmentId'],
        message: 'Select a segment or workflow'
      })
      .nullable()
  })
  .refine((value) => value.questions.length || value.marketing, {
    path: ['questions'],
    message: 'Add a question or marketing opt-in'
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
        if (question.type === 'choice') {
          question.options.forEach((option, optionIndex) => {
            requireText(option.label[language], ['questions', index, 'options', optionIndex, 'label'])
          })
        }
      })
      if (form.marketing) {
        requireText(form.marketing.wording[language], ['marketing', 'wording'])
      }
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
export const checkoutFormSubmissionSchema = z.object({
  revision: z.string().max(100),
  answers: z.record(id, z.string().trim().max(3000)).refine((answers) => Object.keys(answers).length <= 20),
  optIn: z.boolean()
})

export type CheckoutFormInput = z.infer<typeof checkoutFormSchema>
export type CheckoutQuestion = CheckoutFormInput['questions'][number]
export type OfferCheckoutForm = z.infer<typeof offerCheckoutFormSchema>
export type CheckoutFormSubmission = z.infer<typeof checkoutFormSubmissionSchema>
export type CheckoutForm = CheckoutFormInput & { id: string; revision: number; archived: boolean }
export type CheckoutFormOption = Pick<CheckoutForm, 'id' | 'name'>
export interface CheckoutMarketingOptions {
  segments: CheckoutFormOption[]
  workflows: CheckoutFormOption[]
}
export interface PublicCheckoutForm {
  revision: string
  questions: {
    id: string
    type: CheckoutQuestion['type']
    label: string
    required: boolean
    options?: { id: string; label: string }[]
  }[]
  optInWording?: string
}
export interface CheckoutFormSnapshot {
  formId: string
  revision: string
  name: string
  answers: { questionId: string; label: string; value: string }[]
  consent?: { wording: string; at: string; segmentId: string | null; workflowId: string | null }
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
  const shape: Record<string, z.ZodType<string>> = {}
  for (const question of form?.questions ?? []) {
    shape[question.id] = z
      .string()
      .trim()
      .superRefine((answer, ctx) => {
        if (!answer && question.required) {
          ctx.addIssue({ code: 'custom', message: errors?.required ?? 'Answer this question' })
        } else if (
          answer.length > (question.type === 'short' ? 300 : 3000) ||
          (answer && question.options && !question.options.some((option) => option.id === answer))
        ) {
          ctx.addIssue({ code: 'custom', message: errors?.invalid ?? 'Enter a valid answer' })
        }
      })
      .prefault('')
  }
  return z.strictObject(shape)
}
