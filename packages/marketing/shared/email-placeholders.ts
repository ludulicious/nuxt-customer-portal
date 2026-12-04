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

export function fillMarketingEmail(source: string, values: MarketingEmailValues & { topic_label?: string }) {
  const keys =
    values.topic_label === undefined ? marketingEmailPlaceholders : emailPlaceholdersByKind['topic-invitation']
  return renderEmailTemplate(source, values, keys)
}

export const appointmentEmailExamples = {
  contact_name: 'Alex Morgan',
  contact_email: 'alex@example.test',
  appointment_title: 'Online consultation',
  appointment_date: 'Friday, 18 December 2026 at 10:00 CET',
  appointment_url: 'https://example.test/appointments',
  meeting_url: 'https://example.test/meeting'
}
export type AppointmentEmailValues = Record<keyof typeof appointmentEmailExamples, string>
export const appointmentEmailKeys = Object.keys(appointmentEmailExamples) as Array<keyof AppointmentEmailValues>
export const appointmentEmailPlaceholders = new Set<string>(appointmentEmailKeys)

export const topicInvitationEmailExamples = { ...marketingEmailExamples, topic_label: 'Newsletter' }
export type TopicInvitationEmailValues = MarketingEmailValues & { topic_label: string }

export const emailKeysByKind = {
  marketing: marketingEmailKeys,
  appointment: appointmentEmailKeys,
  'topic-invitation': [...marketingEmailKeys, 'topic_label']
}

export const emailPlaceholdersByKind = {
  marketing: marketingEmailPlaceholders,
  appointment: appointmentEmailPlaceholders,
  'topic-invitation': new Set<string>(emailKeysByKind['topic-invitation'])
}
