import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import { fillMarketingEmail, marketingEmailExamples, type MarketingEmailValues } from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale, MarketingEmailPreview } from '../../shared/types'
import type { EmailCopy } from '../../shared/validation'

export function selectEmail(copies: EmailCopy, locale: Locale, fallback: Locale) {
  return [copies[locale], copies[fallback], copies.en, copies.nl].find((value) => value.subject && value.body)!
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
  values: MarketingEmailValues = marketingEmailExamples
): MarketingEmailPreview {
  if (format !== 'markdown') {
    return copy
  }
  const markdownValues = {
    contact_name: escapeMarkdown(values.contact_name),
    contact_email: escapeMarkdown(values.contact_email),
    sender_name: escapeMarkdown(values.sender_name),
    sender_email: escapeMarkdown(values.sender_email),
    unsubscribe_url: values.unsubscribe_url
  }
  return {
    subject: fillMarketingEmail(copy.subject, values).replace(/[\r\n]+/g, ' '),
    body: fillMarketingEmail(copy.body, values),
    html: renderDescription(fillMarketingEmail(copy.body, markdownValues))
  }
}
