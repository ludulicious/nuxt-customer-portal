import { letterPalette } from '../../shared/letter-palette'
import {
  resolvePortalEmailBranding,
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
export async function renderMarketingLetter(input: LetterBody) {
  const { copy, locale } = input,
    nl = locale === 'nl',
    design = copy.design
  const template =
    input.fallback === 'newsletter' ? (design?.template === 'download' ? 'download' : 'newsletter') : input.fallback
  const [brand, style] = await Promise.all([resolvePortalEmailBranding(), marketingStyle(input.storeId)])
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
  const serif = "Georgia,'Times New Roman',serif"
  const bannerInk = art ? '#ffffff' : dark
  const titleColor = template === 'newsletter' ? bannerInk : '#2b2630'
  const heading = `<div style="font:700 11px/1.5 Arial,sans-serif;letter-spacing:1.9px;text-transform:uppercase">${esc(eyebrow || '')}</div><h1 style="font:700 36px/1.13 ${serif};color:${titleColor};margin:12px 0 0">${esc(title)}</h1>${design?.subtitle ? `<div style="font:italic 32px/1.15 ${serif};color:${template === 'newsletter' ? bannerInk : accentText}">${esc(design.subtitle)}</div>` : ''}`
  const logoSrc = logo.startsWith('data:image/')
    ? logo
    : logo.startsWith('/') && !logo.startsWith('//')
      ? http(new URL(logo, baseUrl()).href)
      : http(logo)
  const brandHtml = logoSrc
    ? `<img alt="${esc(brand.brandName)}" src="${esc(logoSrc)}" height="46" style="display:block;width:auto;height:46px;max-width:180px;object-fit:contain">`
    : `<strong style="font:700 23px ${serif};color:${accentText}">${esc(brand.brandName)}</strong>`
  let hero: string
  if (template === 'newsletter') {
    const background = art ? '#382c40' : accent
    hero = `<td align="center" bgcolor="${background}" ${art ? 'background="' + esc(art) + '"' : ''}
      style="background-color:${background};background-size:cover;background-position:center;color:${bannerInk}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td align="center" style="padding:44px 26px;color:${bannerInk};${art ? 'background-color:rgba(30,18,34,.48)' : ''}">${heading}</td>
      </tr></table></td>`
  } else {
    const cover = art
      ? `<img src="${esc(art)}" alt="" width="96" style="display:block;width:96px;max-width:100%;height:auto">`
      : `<table role="presentation" width="82" height="110" cellpadding="0" cellspacing="0" bgcolor="#fffdf7" style="border-left:4px solid ${accent};border-bottom:3px solid ${edge}"><tr><td valign="top" style="padding:12px 8px;color:${accentText};font:italic 14px/1.25 ${serif}">${esc(title)}</td></tr></table>`
    hero = `<td bgcolor="${pale}" class="inset" style="padding:26px 36px;background:${pale};color:${accentText}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>${heading}</td>${template === 'download' ? `<td width="100" align="right" style="padding-left:12px">${cover}</td>` : ''}</tr></table></td>`
  }
  const button = (url: string, label: string) =>
    http(url)
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td bgcolor="${accent}" style="border-radius:7px"><a href="${esc(http(url))}" style="display:inline-block;padding:13px 20px;font:bold 15px/1.3 Arial,sans-serif;text-decoration:none;color:${dark}">${esc(label)}</a></td></tr></table>`
      : ''
  const actions = files.map((f) => ({
    url: f.url,
    label: design?.files?.find((ref) => ref.id === f.id)?.label || 'Download ' + f.name
  }))
  if (input.context?.url && design?.appointmentButton?.trim()) {
    actions.push({ url: input.context.url, label: design.appointmentButton })
  }
  const details = input.context ? [input.context.title, input.context.date].filter(Boolean).join(' · ') : ''
  const buttons = actions.length
    ? `<div style="margin:20px 0">${actions.map((action) => button(action.url, action.label)).join('')}</div>`
    : ''
  const signOff =
    closing || signature
      ? `
    <div style="padding-top:16px;color:#645c66">${esc(closing)}
      <div style="color:${accentText};font:italic 28px/1.35 ${serif}">${esc(signature)}</div>
    </div>`
      : ''
  const footer =
    details || input.footer
      ? `
    <tr><td class="inset foot" style="border-top:1px solid #e6e1e6;padding:14px 36px;color:#625b66;font:12px/1.55 Arial,sans-serif">
      ${esc(details)}${input.footer?.html || ''}
    </td></tr>`
      : ''
  const html = `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(input.subject)}</title>
  <style>
    @media(max-width:480px){.inset{padding:22px!important}.outside{padding:8px 0!important}h1{font-size:29px!important}}
    .message p{margin:0 0 16px}.message a,.foot a{color:${accentText}}
  </style>
</head>
<body style="margin:0;background:#f5f3f5;color:#2b2630;font:16px/1.6 Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(design?.preheader || '')}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" class="outside" style="padding:22px 10px">
      <table role="presentation" align="center" width="620" cellpadding="0" cellspacing="0" bgcolor="#ffffff"
        style="width:100%;max-width:620px;background:white;border:1px solid #e6e1e6;border-radius:10px;overflow:hidden">
        <tr><td style="padding:15px 34px" align="${template === 'newsletter' ? 'center' : 'left'}">${brandHtml}</td></tr>
        <tr>${hero}</tr>
        <tr><td class="inset message" style="padding:30px 36px;color:#332e37;font:16px/1.65 Arial,sans-serif">
          ${input.bodyHtml}${buttons}${signOff}
        </td></tr>
        ${footer}
      </table>
    </td>
  </tr></table>
</body></html>`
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
    /((?:src|background)=")(data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+))"/gi,
    (_all, attr: string, url: string, format: string, bytes: string) => {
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
      return attr + 'cid:' + id + '"'
    }
  )
  return { html: output, attachments }
}
