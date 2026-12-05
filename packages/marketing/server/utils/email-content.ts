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

export function marketingEmailFooter(
  locale: Locale,
  senderName: string,
  address: string,
  links: { preferences: string; unsubscribe: string },
  reason?: string
) {
  const preferences = locale === 'nl' ? 'E-mailvoorkeuren beheren' : 'Manage email preferences'
  const unsubscribe = locale === 'nl' ? 'Afmelden voor alle marketingmails' : 'Unsubscribe from all marketing emails'
  return {
    text: [
      `${senderName}\n${address}`,
      reason,
      `${preferences}: ${links.preferences}\n${unsubscribe}: ${links.unsubscribe}`
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: renderDescription(
      [
        escapeMarkdown(senderName),
        escapeMarkdown(address),
        reason,
        `[${preferences}](${links.preferences}) · [${unsubscribe}](${links.unsubscribe})`
      ]
        .filter(Boolean)
        .join('\n\n')
    )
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

export function previewMarketingEmail(
  copy: EmailCopy[Locale],
  locale: Locale,
  format: EmailSnapshot['format'],
  sender?: { sender_name: string; sender_email: string; address: string }
) {
  const values = {
    ...marketingEmailExamples,
    ...(sender ? { sender_name: sender.sender_name, sender_email: sender.sender_email } : {})
  }
  const email = renderMarketingEmail(copy, format, values)
  const footer = marketingEmailFooter(locale, values.sender_name, sender?.address ?? '100 Example Street', {
    preferences: 'https://example.test/preferences',
    unsubscribe: marketingEmailExamples.unsubscribe_url
  })
  return {
    ...email,
    body: `${email.body}\n\n${footer.text}`,
    ...(email.html === undefined ? {} : { html: `${email.html}<hr>${footer.html}` })
  }
}
