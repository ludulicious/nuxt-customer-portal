import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderLayout } from '../../shared/template-html'
import { letterPalette } from '../../shared/letter-palette'
import {
  resolvePortalEmailBranding,
  renderBrandAsset,
  type PortalEmailAttachment
} from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { LetterCopy, LetterTemplate } from '../../shared/letter-design'
import { isBundledThemeImagePath, type VisualStyle, type VisualStyleField } from '../../shared/visual-styles'
import type { Locale } from '../../shared/types'
import type { DownloadLink } from '../../shared/workspace'
import { marketingArtwork } from './template-style'
import { resolveVisualStyle } from './visual-styles'
import { fileLinks } from './files'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'

const esc = (v: string) =>
  v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
function http(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}
export interface LetterBody {
  storeId: string
  locale: Locale
  copy: LetterCopy
  fallback: LetterTemplate
  subject: string
  bodyHtml: string
  bodyText: string
  footer?: { html: string; text: string }
  files?: DownloadLink[]
  context?: { title: string; date: string; url: string }
}

export type VisualStyleOverride = Pick<VisualStyle, 'html' | 'accent' | 'signature' | 'fields' | 'baseLayout'>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX_RE = /^#[0-9a-f]{6}$/i
const bundledThemeImageCache = new Map<string, string>()

async function loadBundledThemeImage(imagePath: string): Promise<string> {
  if (bundledThemeImageCache.has(imagePath)) {
    return bundledThemeImageCache.get(imagePath)!
  }
  const filename = imagePath.slice('/marketing/themes/'.length)
  const ext = filename.split('.').pop()?.toLowerCase()
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  const candidates = [
    resolve(dirname(fileURLToPath(import.meta.url)), '../../public/marketing/themes', filename),
    resolve(process.cwd(), 'packages/marketing/public/marketing/themes', filename),
    resolve(process.cwd(), 'public/marketing/themes', filename),
    resolve(process.cwd(), '.output/public/marketing/themes', filename)
  ]
  for (const candidate of candidates) {
    try {
      const bytes = await readFile(candidate)
      const dataUrl = `data:${mime};base64,${bytes.toString('base64')}`
      bundledThemeImageCache.set(imagePath, dataUrl)
      return dataUrl
    } catch {
      // Try next candidate path.
    }
  }
  return http(new URL(imagePath, baseUrl()).href)
}

export async function renderMarketingLetter(
  input: LetterBody,
  previewHtml?: string,
  previewVisualStyle?: VisualStyleOverride
) {
  const { copy, locale } = input,
    nl = locale === 'nl',
    design = copy.design
  const template = previewVisualStyle?.baseLayout ?? design?.template ?? input.fallback
  const [brand, visualStyle] = await Promise.all([
    resolvePortalEmailBranding(),
    previewVisualStyle
      ? Promise.resolve(previewVisualStyle)
      : resolveVisualStyle(input.storeId, design?.visualStyleId, template)
  ])
  const source = previewHtml ?? design?.html ?? visualStyle.html
  const fieldByKey = new Map<string, VisualStyleField>(visualStyle.fields.map((field) => [field.key, field]))
  const fieldOverride = (key: string) => {
    const custom = design?.fields?.[key]
    if (custom !== undefined) {
      return custom
    }
    if (key === 'artwork_url') {
      return design?.imageId
    }
    if (key === 'eyebrow' || key === 'title' || key === 'subtitle' || key === 'closing' || key === 'signature') {
      return design?.[key]
    }
    return undefined
  }
  const resolvedValue = (key: string) => {
    const override = fieldOverride(key)
    if (override !== undefined) {
      return override
    }
    return fieldByKey.get(key)?.defaultValue ?? undefined
  }

  const imageFieldValues = new Map<string, string>()
  const artworkCache = new Map<string, string>()
  const loadArtwork = async (id: string | null | undefined) => {
    if (!id) {
      return ''
    }
    if (isBundledThemeImagePath(id)) {
      return loadBundledThemeImage(id)
    }
    if (!UUID_RE.test(id)) {
      return ''
    }
    if (artworkCache.has(id)) {
      return artworkCache.get(id)!
    }
    try {
      const dataUrl = (await marketingArtwork(input.storeId, id)).image
      artworkCache.set(id, dataUrl)
      return dataUrl
    } catch {
      artworkCache.set(id, '')
      return ''
    }
  }

  for (const field of visualStyle.fields) {
    if (field.type === 'image') {
      const raw = resolvedValue(field.key)
      imageFieldValues.set(field.key, await loadArtwork(raw))
    }
  }
  const art = imageFieldValues.has('artwork_url')
    ? imageFieldValues.get('artwork_url')!
    : await loadArtwork(design?.imageId)

  const customAccentRaw = fieldByKey.get('accent')?.type === 'color' ? resolvedValue('accent') : undefined
  const activeAccent =
    (customAccentRaw && HEX_RE.test(customAccentRaw) ? customAccentRaw : null) ||
    visualStyle.accent ||
    brand.primaryColor
  const { accent, pale, onAccent: dark, text: accentText, edge } = letterPalette(activeAccent)
  const title = resolvedValue('title')?.trim() || input.subject
  const eyebrow =
    resolvedValue('eyebrow') ??
    (input.context
      ? input.context.title
      : template === 'download'
        ? nl
          ? 'Je downloads'
          : 'Your downloads'
        : nl
          ? 'Nieuwsbrief'
          : 'Newsletter')
  const logo = brand.brandLogoLight || brand.brandLogoDark
  const signature = resolvedValue('signature') || visualStyle.signature || brand.brandName
  const closing = resolvedValue('closing') ?? (nl ? 'Hartelijks,' : 'Warm regards,')
  const subtitle = resolvedValue('subtitle') || ''
  const files =
    input.files ??
    (design?.files?.length
      ? await fileLinks(
          input.storeId,
          design.files.map((f) => f.id)
        )
      : [])
  const logoSrc = logo.startsWith('data:image/')
    ? logo
    : logo.startsWith('/') && !logo.startsWith('//')
      ? http(new URL(logo, baseUrl()).href)
      : http(logo)
  const actions = files.map((f) => ({
    url: f.url,
    label: design?.files?.find((ref) => ref.id === f.id)?.label || 'Download ' + f.name
  }))
  if (input.context?.url && design?.appointmentButton?.trim()) {
    actions.push({ url: input.context.url, label: design.appointmentButton })
  }
  const details = input.context ? [input.context.title, input.context.date].filter(Boolean).join(' · ') : ''

  const extraSlots: Record<string, string> = {}
  for (const field of visualStyle.fields) {
    if (field.type === 'image') {
      extraSlots[field.key] = esc(imageFieldValues.get(field.key) ?? '')
    } else if (field.type === 'color') {
      const hex = resolvedValue(field.key)
      extraSlots[field.key] = hex && HEX_RE.test(hex) ? hex : accent
    } else {
      extraSlots[field.key] = esc(resolvedValue(field.key) ?? '')
    }
  }

  const html = renderLayout(
    source,
    {
      ...extraSlots,
      locale,
      subject: esc(input.subject),
      preheader: esc(design?.preheader || ''),
      brand_name: esc(brand.brandName),
      brand_tagline: esc(brand.brandTagline),
      brand_primary_color: accent,
      brand_logo: renderBrandAsset(logoSrc, brand.brandName),
      brand_logo_light: renderBrandAsset(brand.brandLogoLight, brand.brandName),
      brand_logo_dark: renderBrandAsset(brand.brandLogoDark, brand.brandName),
      brand_icon_light: renderBrandAsset(brand.brandIconLight, brand.brandName),
      brand_icon_dark: renderBrandAsset(brand.brandIconDark, brand.brandName),
      current_year: String(new Date().getFullYear()),
      brand_logo_url: esc(logoSrc),
      accent,
      accent_text: accentText,
      on_accent: dark,
      pale,
      edge,
      banner_color: art ? '#382c40' : accent,
      banner_text: art ? '#ffffff' : dark,
      artwork_url: esc(art),
      eyebrow: esc(eyebrow || ''),
      title: esc(title),
      subtitle: esc(subtitle),
      body: input.bodyHtml,
      closing: esc(closing),
      signature: esc(signature),
      appointment_details: esc(details),
      footer: (input.footer?.html || '').replaceAll(
        'style="text-decoration:underline"',
        `style="color:${accentText};text-decoration:underline"`
      )
    },
    actions.flatMap((action) => {
      const url = http(action.url)
      return url ? [{ action_url: esc(url), action_label: esc(action.label) }] : []
    }),
    visualStyle.fields.map((field) => field.key)
  )
  const body = [
    input.bodyText,
    ...actions.map((a) => a.label + ' · ' + a.url),
    closing,
    signature,
    details,
    input.footer?.text
  ]
    .filter(Boolean)
    .join('\n\n')
  return { subject: input.subject, body, html }
}

// Mail clients can block data URLs. Keep the preview self-contained and use MIME content IDs in delivered mail.
export function inlineLetterImages(html: string) {
  const attachments: PortalEmailAttachment[] = []
  const ids = new Map<string, string>()
  const output = html.replace(
    /((?:\s)(?:src|background)\s*=\s*)(["'])(data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+))\2/gi,
    (_all, attr: string, quote: string, url: string, format: string, bytes: string) => {
      let id = ids.get(url)
      if (!id) {
        id = 'marketing-image-' + (attachments.length + 1)
        ids.set(url, id)
        attachments.push({
          filename: id + '.' + format,
          content: Buffer.from(bytes, 'base64'),
          contentId: id,
          contentType: 'image/' + format
        })
      }
      return attr + quote + 'cid:' + id + quote
    }
  )
  return { html: output, attachments }
}
