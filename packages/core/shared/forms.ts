import { z } from 'zod'
import type { PortalLanguage as Locale } from './languages'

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
export const formQuestionTypes = ['short', 'long', 'choice', 'checkbox', 'slider', 'multiple', 'marketing'] as const
export const maxFormQuestions = 40

export const formQuestionsSchema = z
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
  .max(maxFormQuestions)
  .refine(uniqueIds)

export function requireFormQuestionTranslations(
  questions: FormQuestion[],
  languages: readonly Locale[],
  ctx: z.RefinementCtx
) {
  for (const language of languages) {
    function requireText(value: string, path: PropertyKey[]) {
      if (!value) {
        ctx.addIssue({ code: 'custom', path: [...path, language], message: 'required' })
      }
    }
    questions.forEach((question, index) => {
      requireText(question.label[language], ['questions', index, 'label'])
      if (question.type === 'choice' || question.type === 'multiple') {
        question.options.forEach((option, optionIndex) => {
          requireText(option.label[language], ['questions', index, 'options', optionIndex, 'label'])
        })
      }
    })
  }
}

const formAnswer = z.union([z.string().trim().max(3000), z.boolean(), z.int(), z.array(id).max(20)])
export const formAnswersSchema = z
  .record(id, formAnswer)
  .refine((answers) => Object.keys(answers).length <= maxFormQuestions)
export type FormQuestion = z.infer<typeof formQuestionsSchema>[number]
export type FormAnswer = z.infer<typeof formAnswer>
export type FormPurposeLabel = { id: string; label: Record<Locale, string> }
export type FormAnswerSnapshot = { questionId: string; label: string; labelHtml?: string; value: FormAnswer }
export type PublicFormQuestion = {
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
export function formAnswerSchema(
  form?: { questions: PublicFormQuestion[] },
  errors?: { required: string; invalid: string }
) {
  const shape: Record<string, z.ZodType<FormAnswer | undefined>> = {}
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
