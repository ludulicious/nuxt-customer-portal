import { z } from 'zod'
import {
  formQuestionsSchema,
  formAnswersSchema,
  requireFormQuestionTranslations,
  type FormAnswerSnapshot,
  type PublicFormQuestion
} from '@nuxt-customer-portal/core/shared/forms'
import type { Locale } from './types'
import type { CheckoutAppearance } from './checkout-appearance'
import type { MarkdownStyle } from './markdown-style'

export {
  formAnswerSchema as checkoutAnswerSchema,
  type FormAnswer as CheckoutAnswer,
  type FormQuestion as CheckoutQuestion,
  type PublicFormQuestion as PublicCheckoutQuestion,
  type FormPurposeLabel as CheckoutPurposeLabel
} from '@nuxt-customer-portal/core/shared/forms'

export const checkoutFormPreviewSchema = z.object({
  locale: z.enum(['en', 'nl']),
  questions: formQuestionsSchema
})

export const checkoutFormSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    questions: formQuestionsSchema
  })
  .refine((value) => value.questions.length, {
    path: ['questions'],
    message: 'Add a question'
  })

export function checkoutFormSchemaFor(languages: readonly Locale[]) {
  return checkoutFormSchema.superRefine((form, ctx) => requireFormQuestionTranslations(form.questions, languages, ctx))
}

export const checkoutFormListSchema = z.object({
  search: z.string().trim().max(120).default(''),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  sortBy: z.enum(['name', 'updatedAt']).default('name'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(100000).default(1)
})
export const defaultCheckoutFormSchema = z.object({ checkoutFormId: z.uuid().nullable() })
export const offerCheckoutFormSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('inherit') }),
  z.object({ mode: z.literal('none') }),
  z.object({ mode: z.literal('replace'), formId: z.uuid() })
])
export const checkoutFormSubmissionSchema = z.object({ revision: z.string().max(100), answers: formAnswersSchema })

export type CheckoutFormInput = z.infer<typeof checkoutFormSchema>
export type CheckoutFormPreviewInput = z.infer<typeof checkoutFormPreviewSchema>
export type OfferCheckoutForm = z.infer<typeof offerCheckoutFormSchema>
export type CheckoutFormSubmission = z.infer<typeof checkoutFormSubmissionSchema>
export type CheckoutForm = CheckoutFormInput & { id: string; revision: number; archived: boolean }
export type CheckoutFormOption = Pick<CheckoutForm, 'id' | 'name'>
export interface CheckoutMarketingOptions {
  segments: CheckoutFormOption[]
  purposes: CheckoutFormOption[]
  workflows: (CheckoutFormOption & { purposeId: string | null })[]
}
export interface PublicCheckoutForm {
  revision: string
  questions: PublicFormQuestion[]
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
  answers: FormAnswerSnapshot[]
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
