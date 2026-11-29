import { z } from 'zod'

export const idSchema = z.uuid()
export const namedSchema = z.object({ name: z.string().trim().min(1).max(120) })
const emailSchema = z.object({
  subject: z.string().trim().max(180),
  body: z.string().trim().max(20000)
})
export const emailCopySchema = z.object({ en: emailSchema, nl: emailSchema }).superRefine((copy, ctx) => {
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
    ctx.addIssue({ code: 'custom', path: ['en', 'subject'], message: 'Add email copy in at least one language' })
  }
})
export const workflowSchema = namedSchema.extend({
  steps: z
    .array(z.object({ waitMinutes: z.number().int().min(0).max(525600), copy: emailCopySchema }))
    .min(1)
    .max(20)
})
export const workflowPauseSchema = z.object({ paused: z.boolean() })
export const membershipSchema = z.object({ contactId: idSchema, add: z.boolean() })
export const enrollmentSchema = z.object({ contactId: idSchema })
export const broadcastSchema = namedSchema.extend({ segmentId: idSchema, copy: emailCopySchema })
export const sendBroadcastSchema = broadcastSchema.extend({
  requestId: idSchema,
  expectedCount: z.number().int().positive()
})
export const senderSchema = z.object({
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
    .optional()
})
export const pageSchema = z.object({
  search: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1)
})
export const permissionSchema = z.object({ token: z.uuid() })
export const webhookSchema = z.object({
  type: z.enum(['email.delivered', 'email.bounced', 'email.complained', 'email.suppressed', 'email.failed']),
  data: z.object({ email_id: z.string(), from: z.string(), to: z.array(z.string()) })
})

export type EmailCopy = z.infer<typeof emailCopySchema>
export type WorkflowInput = z.infer<typeof workflowSchema>
export type BroadcastInput = z.infer<typeof broadcastSchema>
export type SenderInput = z.infer<typeof senderSchema>
