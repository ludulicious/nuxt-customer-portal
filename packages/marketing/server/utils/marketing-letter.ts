import { emailLayout } from './email-layouts'
import { renderLayout } from '../../shared/template-html'
import { letterPalette } from '../../shared/letter-palette'
import {
  resolvePortalEmailBranding,
  renderBrandAsset,
  type PortalEmailAttachment
} from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { LetterCopy, LetterTemplate } from '../../shared/letter-design'
import type { Locale } from '../../shared/types'
import type { DownloadLink } from '../../shared/workspace'
import { marketingStyle, marketingArtwork } from './template-style'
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
export async function renderMarketingLetter(input: LetterBody, previewHtml?: string) {
  const { copy, locale } = input,
    nl = locale === 'nl',
    design = copy.design
  const template =
    input.fallback === 'newsletter' ? (design?.template === 'download' ? 'download' : 'newsletter') : input.fallback
  const [brand, style, source] = await Promise.all([
    resolvePortalEmailBranding(),
    marketingStyle(input.storeId),
    previewHtml ?? emailLayout(input.storeId, template)
  ])
  const { accent, pale, onAccent: dark, text: accentText, edge } = letterPalette(style.accent || brand.primaryColor)
  const title = design?.title?.trim() || input.subject
  const eyebrow =
    design?.eyebrow ??
    (template === 'appointment'
      ? input.context?.title
      : template === 'newsletter'
        ? nl
          ? 'Nieuwsbrief'
          : 'Newsletter'
        : nl
          ? 'Je downloads'
          : 'Your downloads')
  const imageId =
    design?.imageId === undefined
      ? template === 'newsletter'
        ? style.bannerId
        : template === 'download'
          ? style.coverId
          : null
      : design.imageId
  const art = imageId ? (await marketingArtwork(input.storeId, imageId)).image : ''
  const logo = brand.brandLogoLight || brand.brandLogoDark
  const signature = design?.signature ?? (style.signature || brand.brandName)
  const closing = design?.closing ?? (nl ? 'Hartelijks,' : 'Warm regards,')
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
  const html = renderLayout(
    source,
    {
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
      subtitle: esc(design?.subtitle || ''),
      body: input.bodyHtml,
      closing: esc(closing),
      signature: esc(signature),
      appointment_details: esc(details),
      footer: input.footer?.html || ''
    },
    actions.flatMap((action) => {
      const url = http(action.url)
      return url ? [{ action_url: esc(url), action_label: esc(action.label) }] : []
    })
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
