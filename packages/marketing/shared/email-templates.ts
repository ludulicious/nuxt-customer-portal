import { z } from 'zod'
import { marketingEmailSchema, type EmailKind } from './validation'
import {
  letterTemplateSchema,
  templateCopies,
  templateStarterId,
  type LetterTemplate,
  type TemplateContent
} from './letter-design'
import { layoutHtmlSchema } from './template-html'
import type { EmailSnapshot } from './types'

export interface MarketingTemplate {
  id: string
  name: string
  kind: EmailKind
  copy: EmailSnapshot
  html: string | null
  defaultFor: LetterTemplate | null
  isTemplate: boolean
  archivedAt?: string | null
  revision: number
  builtInStarter?: LetterTemplate
}

export const marketingTemplateSchema = marketingEmailSchema
  .safeExtend({
    html: layoutHtmlSchema.nullable().optional(),
    defaultFor: letterTemplateSchema.nullable().optional(),
    isTemplate: z.boolean().optional(),
    revision: z.int().nonnegative().optional()
  })
  .superRefine((value, ctx) => {
    const kind = value.kind ?? 'marketing'
    if (!value.defaultFor) {
      return
    }
    if (value.isTemplate === false) {
      ctx.addIssue({ code: 'custom', path: ['defaultFor'], message: 'invalidTemplateDefault' })
      return
    }
    const valid =
      (kind === 'marketing' && (value.defaultFor === 'download' || value.defaultFor === 'newsletter')) ||
      (kind === 'appointment' && value.defaultFor === 'appointment')
    if (!valid) {
      ctx.addIssue({ code: 'custom', path: ['defaultFor'], message: 'invalidTemplateDefault' })
    }
  })

export type MarketingTemplateInput = z.input<typeof marketingTemplateSchema>

export const starterTemplateDefaults: Record<LetterTemplate, { kind: EmailKind; name: Record<'en' | 'nl', string> }> = {
  download: { kind: 'marketing', name: { en: 'Download email', nl: 'Downloadmail' } },
  newsletter: { kind: 'marketing', name: { en: 'Newsletter', nl: 'Nieuwsbrief' } },
  appointment: { kind: 'appointment', name: { en: 'Appointment preparation', nl: 'Voorbereiding op afspraak' } }
}

export function buildStarterTemplate(
  role: LetterTemplate,
  legacy?: { html: string | null; content: TemplateContent; revision: number }
): MarketingTemplate {
  return {
    id: templateStarterId(role),
    name: starterTemplateDefaults[role].name.en,
    kind: starterTemplateDefaults[role].kind,
    copy: { ...templateCopies(role, legacy?.content), format: 'markdown' },
    html: legacy?.html ?? null,
    defaultFor: role,
    isTemplate: true,
    revision: 0,
    builtInStarter: role
  }
}

export function templateVisualStyle(template: Pick<MarketingTemplate, 'kind' | 'copy' | 'defaultFor'>): LetterTemplate {
  return (
    template.copy.en.design?.template ??
    template.copy.nl.design?.template ??
    template.defaultFor ??
    (template.kind === 'appointment' ? 'appointment' : 'newsletter')
  )
}
