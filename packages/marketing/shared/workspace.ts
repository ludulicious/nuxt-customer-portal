import { letterDesignSchema, type LetterCopy } from './letter-design'
import { z } from 'zod'
import { marketingEmailSchema, idSchema } from './validation'
import type { Locale } from './types'

const draftCopy = z.object({
  design: letterDesignSchema.optional(),
  subject: z.string().max(180),
  body: z.string().max(20000)
})
export const draftSchema = z.object({
  name: z.string().trim().max(120),
  copy: z.object({ en: draftCopy, nl: draftCopy }),
  purposeId: idSchema.nullable(),
  segmentId: idSchema.nullable()
})
export type MailingContent = z.infer<typeof draftSchema>
export interface MailingDraft {
  id: string
  content: MailingContent
  revision: number
  updatedAt: string
}
export const draftSaveSchema = z.object({ content: draftSchema, revision: z.int().nonnegative() })
export const fileSelectionSchema = z
  .array(idSchema)
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length)
export const guideSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    copy: z
      .object({
        en: z.object({
          title: z.string().trim().max(120),
          description: z.string().trim().max(600),
          button: z.string().trim().max(80).optional()
        }),
        nl: z.object({
          title: z.string().trim().max(120),
          description: z.string().trim().max(600),
          button: z.string().trim().max(80).optional()
        })
      })
      .refine((c) => !!(c.en.title || c.nl.title)),
    fileIds: fileSelectionSchema,
    message: marketingEmailSchema.shape.copy,
    newsletterId: idSchema.nullable(),
    askPhone: z.boolean(),
    published: z.boolean()
  })
  .refine((g) => (['en', 'nl'] as const).every((l) => !g.copy[l].title || !!g.message[l].subject), {
    path: ['message'],
    message: 'missingEmailCopy'
  })
export type GuideInput = z.infer<typeof guideSchema>
export type Guide = GuideInput & { id: string; slug: string; revision: number; requests: number }
export type GuideMessage = LetterCopy & { files: DownloadLink[]; locale: Locale; firstName: string }

export const guideUpdateSchema = guideSchema.safeExtend({ revision: z.int().positive() })
export interface BookingProgress {
  id: string
  email: string
  startAt: string
  status: string
  timezone: string
  steps: { step: number; name: string | null; status: string; reason: string | null }[]
}
export interface MarketingOverview {
  draft: MailingDraft | null
  broadcasts: import('./types').Broadcast[]
  sequences: { id: string; name: string; kind: string; count: number }[]
  failures: number
}
export interface DownloadFile {
  id: string
  name: string
  size: number
}
export interface DownloadLink {
  id?: string
  name: string
  url: string
}
