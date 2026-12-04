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

export function renderMarketingEmail(
  copy: EmailCopy[Locale],
  format: EmailSnapshot['format'],
  values: MarketingEmailValues & { topic_label?: string } = marketingEmailExamples
): MarketingEmailPreview {
  if (format !== 'markdown') {
    return copy
  }
  const markdownValues = {
    contact_name: escapeMarkdown(values.contact_name),
    contact_email: escapeMarkdown(values.contact_email),
    sender_name: escapeMarkdown(values.sender_name),
    sender_email: escapeMarkdown(values.sender_email),
    unsubscribe_url: values.unsubscribe_url,
    topic_label: values.topic_label === undefined ? undefined : escapeMarkdown(values.topic_label)
  }
  return {
    subject: fillMarketingEmail(copy.subject, values).replace(/[\r\n]+/g, ' '),
    body: fillMarketingEmail(copy.body, values),
    html: renderDescription(fillMarketingEmail(copy.body, markdownValues))
  }
}

export function renderTopicInvitationEmail(
  copy: EmailCopy[Locale],
  locale: Locale,
  confirmationUrl: string,
  values: TopicInvitationEmailValues
): MarketingEmailPreview {
  const email = renderMarketingEmail(copy, 'markdown', values)
  const label = locale === 'nl' ? 'Bevestig je aanmelding' : 'Confirm your subscription'
  return {
    subject: email.subject,
    body: `${email.body}\n\n${label}: ${confirmationUrl}`,
    html: `${email.html}${renderDescription(`[${label}](${confirmationUrl})`)}`
  }
}
