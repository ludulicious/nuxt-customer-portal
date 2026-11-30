import { renderEmailTemplate } from '@nuxt-customer-portal/core/shared/email-template'

export const marketingEmailExamples = {
  contact_name: 'Alex Morgan',
  contact_email: 'alex@example.test',
  sender_name: 'Example Store',
  sender_email: 'store@example.test',
  unsubscribe_url: 'https://example.test/unsubscribe'
}

export type MarketingEmailValues = Record<keyof typeof marketingEmailExamples, string>
export const marketingEmailKeys = Object.keys(marketingEmailExamples) as Array<keyof MarketingEmailValues>
export const marketingEmailPlaceholders = new Set<string>(marketingEmailKeys)

export function fillMarketingEmail(source: string, values: MarketingEmailValues) {
  return renderEmailTemplate(source, values, marketingEmailPlaceholders)
}
