import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import {
  fillMarketingEmail,
  marketingEmailExamples,
  type MarketingEmailValues,
  type TopicInvitationEmailValues
} from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale, MarketingEmailPreview } from '../../shared/types'
import type { EmailCopy } from '../../shared/validation'

export function selectEmail(copies: EmailCopy, locale: Locale, fallback: Locale) {
  return copies[selectEmailLocale(copies, locale, fallback)]
}

export function selectEmailLocale(copies: EmailCopy, locale: Locale, fallback: Locale) {
  return ([locale, fallback, 'en', 'nl'] as const).find(
    (language) => copies[language].subject && copies[language].body
  )!
}

export function escapeMarkdown(value: string) {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/([\\\x60*_{}[\]()#+!|])/g, '\\$1')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

const escHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

export function marketingEmailFooter(
  locale: Locale,
  senderName: string,
  address: string,
  links: { preferences: string; unsubscribe: string },
  reason?: string,
  options?: { example?: boolean }
) {
  const preferences = locale === 'nl' ? 'E-mailvoorkeuren beheren' : 'Manage preferences'
  const unsubscribe = locale === 'nl' ? 'Afmelden' : 'Unsubscribe'
  const suffix = options?.example ? (locale === 'nl' ? ' (voorbeeld)' : ' (example)') : ''
  const addressOneLine = address
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(', ')
  const senderLine = [senderName.trim(), addressOneLine].filter(Boolean).join(' · ')
  const htmlRows: string[] = []
  if (senderLine) {
    htmlRows.push(`<div style="margin:0 0 6px">${escHtml(senderLine)}</div>`)
  }
  if (reason?.trim()) {
    htmlRows.push(`<div style="margin:0 0 6px">${escHtml(reason.trim())}</div>`)
  }
  htmlRows.push(
    `<div style="margin:0"><a href="${escHtml(links.preferences)}" style="text-decoration:underline">${preferences}</a> &middot; <a href="${escHtml(links.unsubscribe)}" style="text-decoration:underline">${unsubscribe}</a>${escHtml(suffix)}</div>`
  )
  return {
    text: [
      [senderName.trim(), address.trim()].filter(Boolean).join('\n'),
      reason?.trim(),
      `${preferences}: ${links.preferences}\n${unsubscribe}: ${links.unsubscribe}${suffix}`
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: htmlRows.join('\n')
  }
}

export function renderMarketingEmail(
  copy: EmailCopy[Locale],
  format: EmailSnapshot['format'],
  values: MarketingEmailValues | TopicInvitationEmailValues = marketingEmailExamples
): MarketingEmailPreview {
  if (format !== 'markdown') {
    return copy
  }
  const markdownValues = {
    first_name: escapeMarkdown(values.first_name ?? ''),
    contact_name: escapeMarkdown(values.contact_name),
    contact_email: escapeMarkdown(values.contact_email),
    sender_name: escapeMarkdown(values.sender_name),
    sender_email: escapeMarkdown(values.sender_email),
    unsubscribe_url: values.unsubscribe_url,
    ...('topic_label' in values
      ? { topic_label: escapeMarkdown(values.topic_label), confirmation_url: values.confirmation_url }
      : {})
  }
  return {
    subject: fillMarketingEmail(copy.subject, values).replace(/[\r\n]+/g, ' '),
    body: fillMarketingEmail(copy.body, values),
    html: renderDescription(fillMarketingEmail(copy.body, markdownValues), 'topic_label' in values ? ['button'] : [])
  }
}
