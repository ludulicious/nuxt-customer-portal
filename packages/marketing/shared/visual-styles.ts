import { z } from 'zod'
import { letterTemplateSchema, type LetterTemplate, type TemplateStyle } from './letter-design'
import { defaultLayout, validateLayoutHtml, type StoredLayout } from './template-html'

export const visualStyleFieldTypeSchema = z.enum(['text', 'image', 'color'])
export type VisualStyleFieldType = z.infer<typeof visualStyleFieldTypeSchema>

export const bundledThemeImagePattern = /^\/marketing\/themes\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/

export function isBundledThemeImagePath(value: string | null | undefined): value is string {
  return typeof value === 'string' && bundledThemeImagePattern.test(value.trim())
}

export function marketingImagePreviewUrl(value: string | null | undefined): string {
  if (!value) {
    return ''
  }
  const trimmed = value.trim()
  if (isBundledThemeImagePath(trimmed)) {
    return trimmed
  }
  return '/api/marketing/admin/artwork/' + trimmed
}

export const visualStyleFieldKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[a-z][a-z0-9_]*$/, 'Use lowercase letters, numbers, and underscores starting with a letter')

export const visualStyleFieldSchema = z
  .object({
    key: visualStyleFieldKeySchema,
    type: visualStyleFieldTypeSchema,
    label: z.string().trim().min(1).max(100),
    defaultValue: z.string().trim().max(500).nullable().optional()
  })
  .superRefine((field, ctx) => {
    if (!field.defaultValue) {
      return
    }
    if (
      field.type === 'image' &&
      !z.uuid().safeParse(field.defaultValue).success &&
      !isBundledThemeImagePath(field.defaultValue)
    ) {
      ctx.addIssue({ code: 'custom', path: ['defaultValue'], message: 'Select a valid image' })
    }
    if (field.type === 'color' && !/^#[0-9a-f]{6}$/i.test(field.defaultValue)) {
      ctx.addIssue({ code: 'custom', path: ['defaultValue'], message: 'Enter a valid hex colour' })
    }
  })

export type VisualStyleField = z.infer<typeof visualStyleFieldSchema>

export interface VisualStyle {
  id: string
  name: string
  description: string
  baseLayout: LetterTemplate
  html: string
  accent: string | null
  signature: string
  fields: VisualStyleField[]
  builtInRole?: LetterTemplate | null
  archivedAt?: string | null
  revision: number
}

export const visualStyleBuiltInPrefix = 'builtin:'
export function visualStyleBuiltInId(role: LetterTemplate) {
  return `${visualStyleBuiltInPrefix}${role}` as const
}
export function visualStyleBuiltInRole(id: string): LetterTemplate | null {
  if (!id.startsWith(visualStyleBuiltInPrefix)) {
    return null
  }
  const parsed = letterTemplateSchema.safeParse(id.slice(visualStyleBuiltInPrefix.length))
  return parsed.success ? parsed.data : null
}

export const visualStyleSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(240).default(''),
    baseLayout: letterTemplateSchema.default('newsletter'),
    html: z.string().trim().min(1).max(100_000),
    accent: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable()
      .optional(),
    signature: z.string().trim().max(100).default(''),
    fields: z
      .array(visualStyleFieldSchema)
      .max(20)
      .default([])
      .refine((items) => new Set(items.map((item) => item.key)).size === items.length, {
        message: 'duplicateFieldKey'
      }),
    revision: z.int().nonnegative().optional()
  })
  .superRefine((value, ctx) => {
    const issue = validateLayoutHtml(
      value.html,
      value.fields.map((field) => field.key)
    )
    if (issue) {
      ctx.addIssue({ code: 'custom', path: ['html'], message: issue })
    }
  })

export type VisualStyleInput = z.input<typeof visualStyleSchema>

export const builtInVisualStyleDefaults: Record<
  LetterTemplate,
  { name: Record<'en' | 'nl', string>; description: Record<'en' | 'nl', string> }
> = {
  newsletter: {
    name: { en: 'Banner', nl: 'Banner' },
    description: {
      en: 'Full-width header banner with photo, centered title, and sign-off.',
      nl: 'Volledige headerbanner met foto, gecentreerde titel en afsluiting.'
    }
  },
  download: {
    name: { en: 'Cover', nl: 'Omslag' },
    description: {
      en: 'Split header with a cover image on the right and download buttons.',
      nl: 'Header met omslagafbeelding aan de rechterkant en downloadknoppen.'
    }
  },
  appointment: {
    name: { en: 'Simple header', nl: 'Eenvoudige kop' },
    description: {
      en: 'Clean, text-focused header designed for reminders and personal updates.',
      nl: 'Rustige kop gericht op tekst voor herinneringen en persoonlijke berichten.'
    }
  }
}

export function defaultVisualStyleFields(role: LetterTemplate, legacyStyle?: TemplateStyle | null): VisualStyleField[] {
  const sig = legacyStyle?.signature ?? ''
  if (role === 'download') {
    return [
      { key: 'artwork_url', type: 'image', label: 'Cover image', defaultValue: legacyStyle?.coverId ?? null },
      { key: 'eyebrow', type: 'text', label: 'Text above the title', defaultValue: '' },
      { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
      { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
      { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: '' },
      { key: 'signature', type: 'text', label: 'Signature', defaultValue: sig }
    ]
  }
  if (role === 'appointment') {
    return [
      { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
      { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
      { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: '' },
      { key: 'signature', type: 'text', label: 'Signature', defaultValue: sig }
    ]
  }
  return [
    { key: 'artwork_url', type: 'image', label: 'Newsletter photo', defaultValue: legacyStyle?.bannerId ?? null },
    { key: 'eyebrow', type: 'text', label: 'Text above the title', defaultValue: '' },
    { key: 'title', type: 'text', label: 'Email heading', defaultValue: '' },
    { key: 'subtitle', type: 'text', label: 'Subtitle', defaultValue: '' },
    { key: 'closing', type: 'text', label: 'Sign-off', defaultValue: '' },
    { key: 'signature', type: 'text', label: 'Signature', defaultValue: sig }
  ]
}

export function buildBuiltInVisualStyle(
  role: LetterTemplate,
  legacyStyle?: TemplateStyle | null,
  legacyLayout?: StoredLayout
): VisualStyle {
  return {
    id: visualStyleBuiltInId(role),
    name: builtInVisualStyleDefaults[role].name.en,
    description: builtInVisualStyleDefaults[role].description.en,
    baseLayout: role,
    html: legacyLayout?.html ?? defaultLayout(role),
    accent: legacyStyle?.accent ?? null,
    signature: legacyStyle?.signature ?? '',
    fields: defaultVisualStyleFields(role, legacyStyle),
    builtInRole: role,
    archivedAt: null,
    revision: 0
  }
}

export function slugifyVisualStyleFieldKey(label: string) {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
  if (!slug) {
    return ''
  }
  return /^[a-z]/.test(slug) ? slug : `field_${slug}`.slice(0, 60)
}
