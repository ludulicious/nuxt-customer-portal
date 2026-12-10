import { z } from 'zod'
import { layoutHtmlSchema } from './template-html'

export const letterTemplateSchema = z.enum(['download', 'newsletter', 'appointment'])
export type LetterTemplate = z.infer<typeof letterTemplateSchema>
export const letterFileSchema = z.object({
  id: z.uuid(),
  name: z.string().max(512),
  label: z.string().trim().max(120).optional()
})
export const letterDesignSchema = z.object({
  template: letterTemplateSchema,
  visualStyleId: z.string().trim().min(1).max(100).optional(),
  preheader: z.string().trim().max(180).optional(),
  eyebrow: z.string().trim().max(90).optional(),
  title: z.string().trim().max(150).optional(),
  subtitle: z.string().trim().max(150).optional(),
  imageId: z.uuid().nullable().optional(),
  closing: z.string().trim().max(100).optional(),
  signature: z.string().trim().max(100).optional(),
  appointmentButton: z.string().trim().max(90).optional(),
  fields: z
    .record(
      z
        .string()
        .trim()
        .min(1)
        .max(60)
        .regex(/^[a-z][a-z0-9_]*$/),
      z.string().max(500).nullable()
    )
    .optional(),
  html: layoutHtmlSchema.optional(),
  files: z
    .array(letterFileSchema)
    .max(100)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length)
    .optional()
})
export type LetterDesign = z.infer<typeof letterDesignSchema>
export type LetterCopy = { subject: string; body: string; design?: LetterDesign }
export const templateStyleSchema = z.object({
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
  signature: z.string().trim().max(100),
  bannerId: z.uuid().nullable(),
  coverId: z.uuid().nullable()
})
export type TemplateStyle = z.infer<typeof templateStyleSchema>
export const defaultTemplateStyle: TemplateStyle = { accent: null, signature: '', bannerId: null, coverId: null }
export function newLetterCopy(template: LetterTemplate, locale: 'nl' | 'en'): LetterCopy {
  const nl = locale === 'nl'
  const subject = {
    download: nl ? 'Je bestanden staan klaar' : 'Your downloads are ready',
    newsletter: nl ? 'Een nieuwe week' : 'A new week',
    appointment: nl ? 'Voor onze afspraak' : 'Before our appointment'
  }[template]
  const intro = {
    download: nl ? 'Hier vind je de bestanden die je hebt aangevraagd.' : 'Here are the files you requested.',
    newsletter: nl ? 'Wat wil je deze week aandacht geven?' : 'What would you like to focus on this week?',
    appointment: nl
      ? 'Wat wil je graag bespreken tijdens onze afspraak?'
      : 'What would you like to discuss at our appointment?'
  }[template]
  const greeting = nl
    ? '{{#if first_name}}Hoi {{first_name}},{{else}}Hoi,{{/if}}'
    : '{{#if first_name}}Hi {{first_name}},{{else}}Hi,{{/if}}'
  const design: LetterDesign = { template }
  if (template === 'newsletter') {
    design.title = nl ? 'Een rustige start' : 'A fresh start'
    design.subtitle = nl ? 'van je week' : 'to your week'
  }
  return { subject, body: greeting + '\n\n' + intro, design }
}

export type TemplateContent = Partial<Record<'en' | 'nl', LetterCopy>>
export function templateCopies(kind: LetterTemplate, content: TemplateContent = {}) {
  return { en: content.en ?? newLetterCopy(kind, 'en'), nl: content.nl ?? newLetterCopy(kind, 'nl') }
}
export function pruneTemplateFiles(content: TemplateContent, availableIds: ReadonlySet<string>): TemplateContent {
  const result: TemplateContent = {}
  for (const locale of ['en', 'nl'] as const) {
    const copy = content[locale]
    if (!copy) {
      continue
    }
    const files = copy.design?.files
    if (!files?.length) {
      result[locale] = copy
      continue
    }
    const kept = files.filter((file) => availableIds.has(file.id))
    if (kept.length === files.length) {
      result[locale] = copy
      continue
    }
    const { files: _removed, ...rest } = copy.design!
    result[locale] = { ...copy, design: kept.length ? { ...rest, files: kept } : rest }
  }
  return result
}
export function defaultTemplateFileIds(
  content: TemplateContent | undefined,
  locale: 'en' | 'nl',
  availableIds: ReadonlySet<string>
) {
  const available = (lang: 'en' | 'nl') =>
    (content?.[lang]?.design?.files ?? []).map((file) => file.id).filter((id) => availableIds.has(id))
  const current = available(locale)
  return current.length ? current : available(locale === 'nl' ? 'en' : 'nl')
}

export const templateStarterPrefix = 'starter:'
export function templateStarterId(role: LetterTemplate) {
  return `${templateStarterPrefix}${role}` as const
}
export function templateStarterRole(id: string): LetterTemplate | null {
  if (!id.startsWith(templateStarterPrefix)) {
    return null
  }
  const parsed = letterTemplateSchema.safeParse(id.slice(templateStarterPrefix.length))
  return parsed.success ? parsed.data : null
}
export function applyTemplateHtml<T extends { en: LetterCopy; nl: LetterCopy }>(
  copy: T,
  html?: string | null,
  fallbackTemplate: LetterTemplate = 'newsletter'
): T {
  const cleanHtml = html?.trim() || undefined
  const withHtml = (letter: LetterCopy): LetterCopy => {
    if (!cleanHtml) {
      if (!letter.design?.html) {
        return letter
      }
      const { html: _removed, ...rest } = letter.design
      return { ...letter, design: rest }
    }
    return {
      ...letter,
      design: { template: letter.design?.template ?? fallbackTemplate, ...letter.design, html: cleanHtml }
    }
  }
  return { ...copy, en: withHtml(copy.en), nl: withHtml(copy.nl) }
}
export function stripCopyHtml<T extends { en: LetterCopy; nl: LetterCopy }>(copy: T): T {
  return applyTemplateHtml(copy, null)
}
