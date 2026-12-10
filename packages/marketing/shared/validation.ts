import { letterDesignSchema } from './letter-design'
import { badgeColorSchema } from './badge-colors'
import { z } from 'zod'
import { validateEmailTemplateSyntax } from '@nuxt-customer-portal/core/shared/email-template'
import { smtpHostSchema, smtpPortSchema, smtpSecuritySchema } from '@nuxt-customer-portal/core/shared/smtp'
import {
  formAnswersSchema,
  formQuestionsSchema,
  requireFormQuestionTranslations
} from '@nuxt-customer-portal/core/shared/forms'
import { portalLanguageCodes } from '@nuxt-customer-portal/core/shared/languages'
import { emailPlaceholdersByKind, topicInvitationBodyPlaceholders } from './email-placeholders'
import { appointmentTimingSchema } from './workflow-timing'

export const idSchema = z.uuid()
export const namedSchema = z.object({ name: z.string().trim().min(1).max(120) })
export const segmentSchema = namedSchema.extend({ color: badgeColorSchema })
const signupCopy = z.object({ title: z.string().trim().max(120), description: z.string().trim().max(600) })
export const signupFormSchema = namedSchema
  .extend({
    purposeId: idSchema,
    questions: formQuestionsSchema.optional(),
    published: z.boolean(),
    copy: z
      .object({ en: signupCopy, nl: signupCopy })
      .refine(
        ({ en, nl }) =>
          Boolean((en.title || nl.title) && (!en.description || en.title) && (!nl.description || nl.title)),
        { message: 'signupTitleRequired' }
      )
  })
  .superRefine(({ copy, questions, purposeId }, ctx) => {
    requireFormQuestionTranslations(
      questions ?? [],
      portalLanguageCodes.filter((language) => !!copy[language].title),
      ctx
    )
    const assigned = new Set([purposeId])
    questions?.forEach((question, index) => {
      if (question.type !== 'marketing') {
        return
      }
      if ((question.purposeId && assigned.has(question.purposeId)) || question.segmentId) {
        ctx.addIssue({ code: 'custom', path: ['questions', index, 'purposeId'], message: 'signupConsentPurpose' })
      }
      if (question.purposeId) {
        assigned.add(question.purposeId)
      }
    })
  })
export const signupSubmissionSchema = z.object({
  name: z.string().trim().max(120).optional(),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  newsletter: z.boolean().optional(),
  requestId: idSchema.optional(),
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  answers: formAnswersSchema.optional()
})
export const signupLocaleSchema = z.enum(['en', 'nl'])
export const signupSlugSchema = z
  .string()
  .max(110)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
export const liveSignupSubmissionSchema = signupSubmissionSchema.extend({
  locale: signupLocaleSchema,
  revision: z.number().int().positive(),
  topic: z.string().max(120),
  consentLabels: z
    .record(idSchema, z.string().max(120))
    .refine((labels) => Object.keys(labels).length <= 40)
    .optional()
})
export type SignupFormInput = z.infer<typeof signupFormSchema>
export type SignupSubmission = z.infer<typeof signupSubmissionSchema>
export type LiveSignupSubmission = z.infer<typeof liveSignupSubmissionSchema>
const purposeLabel = z.string().trim().max(120)
export const purposeSchema = namedSchema
  .extend({
    label: z.object({ en: purposeLabel, nl: purposeLabel }),
    color: badgeColorSchema,
    invitationEmailId: idSchema.nullable().optional()
  })
  .refine(({ label }) => label.en || label.nl, { path: ['label'], message: 'required' })
const emailSchema = z.object({
  design: letterDesignSchema.optional(),
  subject: z.string().trim().max(180),
  body: z.string().trim().max(20000)
})
export const emailKindSchema = z.enum(['marketing', 'appointment', 'topic-invitation'])
function validateEmailCopy(
  copy: z.infer<typeof emailSchema>,
  kind: z.infer<typeof emailKindSchema>,
  ctx: z.RefinementCtx,
  path: string[] = []
) {
  for (const field of ['subject', 'body'] as const) {
    const keys =
      kind === 'topic-invitation' && field === 'body' ? topicInvitationBodyPlaceholders : emailPlaceholdersByKind[kind]
    try {
      validateEmailTemplateSyntax(copy[field], keys)
    } catch {
      ctx.addIssue({ code: 'custom', path: [...path, field], message: 'invalidEmailTemplate' })
    }
  }
}

export const marketingEmailPreviewSchema = emailSchema
  .extend({ kind: emailKindSchema.default('marketing'), locale: z.enum(['en', 'nl']).default('en') })
  .superRefine((copy, ctx) => validateEmailCopy(copy, copy.kind, ctx))

const emailCopySchema = z.object({ en: emailSchema, nl: emailSchema }).superRefine((copy, ctx) => {
  for (const language of ['en', 'nl'] as const) {
    const { subject, body } = copy[language]
    if (subject && !body) {
      ctx.addIssue({ code: 'custom', path: [language, 'body'], message: 'Enter a message' })
    }
    if (body && !subject) {
      ctx.addIssue({ code: 'custom', path: [language, 'subject'], message: 'Enter a subject' })
    }
  }
  if (!copy.en.subject && !copy.nl.subject) {
    ctx.addIssue({ code: 'custom', message: 'missingEmailCopy' })
  }
})
export const marketingEmailSchema = namedSchema
  .extend({
    kind: emailKindSchema.default('marketing'),
    copy: emailCopySchema
  })
  .superRefine(({ copy, kind }, ctx) => {
    for (const language of ['en', 'nl'] as const) {
      validateEmailCopy(copy[language], kind, ctx, ['copy', language])
    }
  })
const checkoutTriggerSchema = z.object({
  type: z.literal('checkout-opt-in'),
  formId: idSchema,
  questionId: idSchema
})
export const signupConditionSchema = z.object({
  questionId: idSchema,
  value: z.union([z.string().trim().min(1).max(3000), z.boolean(), z.int()])
})
export const signupTriggerSchema = z.object({ formId: idSchema, condition: signupConditionSchema.nullable() })
export type SignupTrigger = z.infer<typeof signupTriggerSchema>

const emailActionSchema = z.object({ type: z.literal('email'), emailId: idSchema })
const segmentActionSchema = z.object({ type: z.literal('add-to-segment'), segmentId: idSchema })
export const workflowActionSchema = z.discriminatedUnion('type', [emailActionSchema, segmentActionSchema])
export const maxWorkflowActions = 20
const checkoutWorkflowStep = z.object({
  waitMinutes: z.int().min(0).max(525600),
  action: z.union([workflowActionSchema, z.object({ type: z.literal('wait') })])
})
const checkoutWorkflowSteps = z
  .array(checkoutWorkflowStep)
  .max(maxWorkflowActions * 2 + 1)
  .superRefine((steps, ctx) => {
    const actions = steps.filter(({ action }) => action.type !== 'wait').length
    if (!actions || actions > maxWorkflowActions) {
      ctx.addIssue({ code: 'custom', message: actions ? 'tooManyWorkflowActions' : 'workflowActionRequired' })
    }
    if (
      steps.some(
        (step, index) =>
          steps[index - 1]?.action.type === 'wait' && (step.action.type === 'wait' || step.waitMinutes > 0)
      )
    ) {
      ctx.addIssue({ code: 'custom', message: 'adjacentWorkflowWaits' })
    }
  })
export const checkoutWorkflowSchema = namedSchema.extend({
  kind: z.literal('checkout').optional(),
  purposeId: idSchema,
  signupFormIds: z.array(idSchema).max(40).optional(),
  signupTriggers: z
    .array(signupTriggerSchema)
    .max(40)
    .refine((triggers) => new Set(triggers.map(({ formId }) => formId)).size === triggers.length, {
      message: 'duplicateSignupTrigger'
    })
    .optional(),
  triggers: z
    .array(checkoutTriggerSchema)
    .max(40)
    .superRefine((triggers, ctx) => {
      const seen = new Set<string>()
      triggers.forEach((trigger, index) => {
        const key = trigger.formId + ':' + trigger.questionId
        if (seen.has(key)) {
          ctx.addIssue({ code: 'custom', path: [index, 'questionId'], message: 'duplicateTrigger' })
        }
        seen.add(key)
      })
    })
    .optional(),
  steps: checkoutWorkflowSteps
})
export const appointmentTriggerSchema = z.object({
  productId: idSchema,
  date: z.iso.date().nullable()
})
export const appointmentWorkflowSchema = namedSchema.extend({
  kind: z.literal('appointment'),
  appointmentTrigger: appointmentTriggerSchema,
  steps: z
    .array(z.object({ timing: appointmentTimingSchema, action: emailActionSchema }))
    .min(1)
    .max(20)
})
export const workflowSchema = z.discriminatedUnion('kind', [checkoutWorkflowSchema, appointmentWorkflowSchema])
export const workflowSaveSchema = workflowSchema.and(z.object({ publish: z.boolean().optional() }))
const draftId = z.union([z.literal(''), idSchema]).default('')
const draftEmailAction = emailActionSchema.extend({ emailId: draftId })
export const draftWorkflowActionSchema = z.discriminatedUnion('type', [
  draftEmailAction,
  segmentActionSchema.extend({ segmentId: draftId })
])
export const checkoutWorkflowDraftSchema = checkoutWorkflowSchema.omit({ signupFormIds: true }).extend({
  purposeId: draftId,
  triggers: z
    .array(checkoutTriggerSchema.extend({ formId: draftId, questionId: draftId }))
    .max(40)
    .optional(),
  signupTriggers: z
    .array(
      signupTriggerSchema.extend({
        condition: signupConditionSchema
          .extend({ value: z.union([z.literal(''), signupConditionSchema.shape.value]) })
          .nullable()
      })
    )
    .max(40)
    .optional(),
  steps: z
    .array(
      checkoutWorkflowStep.extend({
        action: z.union([draftWorkflowActionSchema, z.object({ type: z.literal('wait') })])
      })
    )
    .max(maxWorkflowActions * 2 + 1)
    .default([])
})
export const appointmentWorkflowDraftSchema = appointmentWorkflowSchema.extend({
  appointmentTrigger: appointmentTriggerSchema.extend({ productId: draftId }).default({ productId: '', date: null }),
  steps: z
    .array(appointmentWorkflowSchema.shape.steps.element.extend({ action: draftEmailAction }))
    .max(20)
    .default([])
})
export const workflowDraftSchema = z.discriminatedUnion('kind', [
  checkoutWorkflowDraftSchema,
  appointmentWorkflowDraftSchema
])
export type WorkflowDraftInput = z.infer<typeof workflowDraftSchema>
export type AppointmentTrigger = z.infer<typeof appointmentTriggerSchema>
export type CheckoutWorkflowInput = z.infer<typeof checkoutWorkflowSchema>
export type AppointmentWorkflowInput = z.infer<typeof appointmentWorkflowSchema>
export const workflowPauseSchema = z.object({ paused: z.boolean() })
export const membershipSchema = z.object({ contactId: idSchema, add: z.boolean() })
export const contactSegmentsSchema = z
  .object({ add: z.array(idSchema), remove: z.array(idSchema) })
  .refine(({ add, remove }) => {
    const added = new Set(add)
    return added.size === add.length && new Set(remove).size === remove.length && !remove.some((id) => added.has(id))
  }, 'Select each segment once')
export const editContactSchema = z.object({
  segments: contactSegmentsSchema,
  removeOptIn: z.boolean()
})
export const topicInvitationSchema = z.object({ purposeId: idSchema })
export const enrollmentSchema = z.object({ contactId: idSchema })
export const broadcastSchema = namedSchema
  .extend({
    segmentId: idSchema.nullable(),
    purposeId: idSchema,
    emailId: idSchema.optional(),
    draftId: idSchema.optional()
  })
  .refine((input) => !!input.emailId !== !!input.draftId, { path: ['emailId'], message: 'chooseEmailRequired' })
export const sendBroadcastSchema = broadcastSchema.safeExtend({
  requestId: idSchema,
  expectedCount: z.number().int().positive(),
  expectedEmailRevision: z.number().int().positive()
})
export const senderProviderSchema = z.enum(['resend', 'smtp'])
export const senderSchema = z
  .object({
    provider: senderProviderSchema.default('resend'),
    email: z.email().trim().toLowerCase(),
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^<>\r\n]+$/),
    address: z.string().trim().min(5).max(500),
    apiKey: z
      .string()
      .trim()
      .regex(/^re_[a-zA-Z0-9_]+$/)
      .max(300)
      .optional(),
    webhookSecret: z
      .string()
      .trim()
      .regex(/^whsec_[a-zA-Z0-9+/=_-]+$/)
      .max(300)
      .optional(),
    smtpHost: z.union([z.literal(''), smtpHostSchema]).optional(),
    smtpPort: smtpPortSchema.optional(),
    smtpSecurity: smtpSecuritySchema.optional(),
    smtpUsername: z.string().trim().max(320).optional(),
    smtpPassword: z.string().max(500).optional(),
    clearSmtpPassword: z.boolean().optional()
  })
  .superRefine((value, ctx) => {
    if (value.provider === 'smtp') {
      if (!value.smtpHost || !smtpHostSchema.safeParse(value.smtpHost).success) {
        ctx.addIssue({ code: 'custom', path: ['smtpHost'], message: 'Enter a valid SMTP host' })
      }
      if (!value.smtpPort) {
        ctx.addIssue({ code: 'custom', path: ['smtpPort'], message: 'Enter a valid SMTP port' })
      }
    }
  })
export const pageSchema = z.object({
  search: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1)
})
export const workflowListSchema = pageSchema.extend({ status: z.literal('archived').optional() })
export type WorkflowListQuery = z.infer<typeof workflowListSchema>
export const workflowDeleteSchema = z.object({ name: z.string().min(1) })
export const contactListSchema = pageSchema.extend({
  segmentId: idSchema.optional(),
  optIn: z.enum(['confirmed', 'pending', 'none', 'unsubscribed', 'suppressed']).optional()
})
export type ContactListQuery = z.infer<typeof contactListSchema>
export const purposeListSchema = pageSchema.extend({
  sortBy: z.enum(['name', 'createdAt']).default('name'),
  sortDir: z.enum(['asc', 'desc']).default('asc')
})
export type PurposeListQuery = z.infer<typeof purposeListSchema>

export const permissionSchema = z.object({ token: z.uuid() })
export const topicWithdrawalSchema = permissionSchema.extend({ purposeId: idSchema })
export const webhookSchema = z.object({
  type: z.enum(['email.delivered', 'email.bounced', 'email.complained', 'email.suppressed', 'email.failed']),
  data: z.object({ email_id: z.string(), from: z.string(), to: z.array(z.string()) })
})

export type SegmentInput = z.infer<typeof segmentSchema>
export type PurposeInput = z.infer<typeof purposeSchema>
export type EmailKind = z.infer<typeof emailKindSchema>
export type EmailCopy = z.infer<typeof emailCopySchema>
export type MarketingEmailInput = z.input<typeof marketingEmailSchema>
export type WorkflowInput = z.infer<typeof workflowSchema>
export type WorkflowTrigger = z.infer<typeof checkoutTriggerSchema>
export type BroadcastInput = z.infer<typeof broadcastSchema>
export type ContactSegmentsInput = z.infer<typeof contactSegmentsSchema>
export type EditContactInput = z.infer<typeof editContactSchema>
export type SendBroadcastInput = z.infer<typeof sendBroadcastSchema>
export type SenderInput = z.infer<typeof senderSchema>
