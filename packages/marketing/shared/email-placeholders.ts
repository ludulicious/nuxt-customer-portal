import { renderEmailTemplate } from '@nuxt-customer-portal/core/shared/email-template'

export const marketingEmailExamples = {
  first_name: 'Alex',
  contact_name: 'Alex Morgan',
  contact_email: 'alex@example.test',
  sender_name: 'Example Store',
  sender_email: 'store@example.test',
  unsubscribe_url: 'https://example.test/unsubscribe'
}

export type MarketingEmailValues = Record<Exclude<keyof typeof marketingEmailExamples, 'first_name'>, string> & {
  first_name?: string
}
export const marketingEmailKeys = Object.keys(marketingEmailExamples) as Array<keyof MarketingEmailValues>
export const marketingEmailPlaceholders = new Set<string>(marketingEmailKeys)

export type TopicInvitationEmailValues = MarketingEmailValues & { topic_label: string; confirmation_url: string }

export function fillMarketingEmail(source: string, values: MarketingEmailValues | TopicInvitationEmailValues) {
  const keys = 'topic_label' in values ? topicInvitationBodyPlaceholders : marketingEmailPlaceholders
  return renderEmailTemplate(source, { ...values, first_name: values.first_name ?? '' }, keys)
}

export const appointmentEmailExamples = {
  first_name: 'Alex',
  contact_name: 'Alex Morgan',
  contact_email: 'alex@example.test',
  appointment_title: 'Online consultation',
  appointment_date: 'Friday, 18 December 2026 at 10:00 CET',
  appointment_url: 'https://example.test/appointments',
  meeting_url: 'https://example.test/meeting'
}
export type AppointmentEmailValues = Record<Exclude<keyof typeof appointmentEmailExamples, 'first_name'>, string> & {
  first_name?: string
}
export const appointmentEmailKeys = Object.keys(appointmentEmailExamples) as Array<keyof AppointmentEmailValues>
export const appointmentEmailPlaceholders = new Set<string>(appointmentEmailKeys)

export const topicInvitationEmailExamples = {
  ...marketingEmailExamples,
  topic_label: 'Newsletter',
  confirmation_url: 'https://example.test/confirm-topic'
}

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
export const topicInvitationBodyKeys = [...emailKeysByKind['topic-invitation'], 'confirmation_url']
export const topicInvitationBodyPlaceholders = new Set<string>(topicInvitationBodyKeys)
