import { renderEmailTemplate } from '@nuxt-customer-portal/core/shared/email-template'
import type { PortalEmailDefinition } from '@nuxt-customer-portal/core/shared/types/feature'
import { renderPortalEmail, sendPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import {
  appointmentEmailExamples,
  appointmentEmailPlaceholders,
  type AppointmentEmailValues
} from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { escapeMarkdown } from './email-content'

const emailDefinition: PortalEmailDefinition = {
  id: 'appointment-workflow',
  labelKey: 'marketing.kind.appointment',
  placeholders: [
    { key: 'subject_line', labelKey: 'marketing.subject', example: 'Your appointment' },
    { key: 'appointment_message', labelKey: 'marketing.message', example: 'See you soon.' }
  ],
  defaults: {
    en: {
      subject: 'Your appointment',
      body: 'See your appointment in the portal.',
      footer: 'You received this message about an appointment you booked.'
    },
    nl: {
      subject: 'Je afspraak',
      body: 'Bekijk je afspraak in het portaal.',
      footer: 'Je ontvangt dit bericht over een afspraak die je hebt geboekt.'
    }
  }
}

function markdownValues(values: AppointmentEmailValues) {
  return {
    first_name: escapeMarkdown(values.first_name ?? ''),
    contact_name: escapeMarkdown(values.contact_name),
    contact_email: escapeMarkdown(values.contact_email),
    appointment_title: escapeMarkdown(values.appointment_title),
    appointment_date: escapeMarkdown(values.appointment_date),
    appointment_url: values.appointment_url,
    meeting_url: values.meeting_url
  }
}

export function previewAppointmentWorkflowEmail(copy: EmailSnapshot[Locale], locale: Locale) {
  const values =
    locale === 'nl'
      ? {
          ...appointmentEmailExamples,
          appointment_title: 'Online consult',
          appointment_date: 'vrijdag 18 december 2026 om 10.00 CET'
        }
      : appointmentEmailExamples
  return {
    subject: renderEmailTemplate(copy.subject, values, appointmentEmailPlaceholders),
    body: renderEmailTemplate(copy.body, values, appointmentEmailPlaceholders),
    html: renderDescription(renderEmailTemplate(copy.body, markdownValues(values), appointmentEmailPlaceholders))
  }
}

export interface AppointmentWorkflowMessage {
  email: string
  locale: Locale
  copy: EmailSnapshot[Locale]
  values: AppointmentEmailValues
}

export function formatAppointmentWorkflowDate(at: Date, timezone: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: timezone
  }).format(at)
}

function appointmentWorkflowEmailInput(message: AppointmentWorkflowMessage) {
  // Render the subject with plain values and escape customer data inserted into Markdown.
  const subject = renderEmailTemplate(message.copy.subject, message.values, appointmentEmailPlaceholders).replace(
    /[\r\n]+/g,
    ' '
  )
  const body = renderDescription(
    renderEmailTemplate(message.copy.body, markdownValues(message.values), appointmentEmailPlaceholders)
  )
  return {
    moduleId: 'marketing',
    definition: emailDefinition,
    locale: message.locale,
    text: {
      subject: '{{subject_line}}',
      body: '{{appointment_message}}',
      footer: emailDefinition.defaults[message.locale].footer
    },
    values: { subject_line: subject, appointment_message: body }
  }
}

export async function renderAppointmentWorkflowMessage(message: AppointmentWorkflowMessage) {
  const { subject, html } = await renderPortalEmail(appointmentWorkflowEmailInput(message))
  return { locale: message.locale, subject, html }
}

export async function sendAppointmentWorkflowEmail(id: string, message: AppointmentWorkflowMessage) {
  const result = await sendPortalEmail({
    ...appointmentWorkflowEmailInput(message),
    to: message.email,
    idempotencyKey: `appointment-workflow:${id}`
  })
  if (!result.id) {
    throw new Error('Email transport did not return a delivery ID')
  }
  return result.id
}
