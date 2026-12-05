import { inlineLetterImages, renderMarketingLetter } from './marketing-letter'
import { renderEmailTemplate } from '@nuxt-customer-portal/core/shared/email-template'
import { sendRenderedPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import { appointmentEmailPlaceholders, type AppointmentEmailValues } from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { escapeMarkdown } from './email-content'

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

export async function renderAppointmentWorkflowMessage(
  message: AppointmentWorkflowMessage & { storeId: string },
  previewHtml?: string
) {
  const subject = renderEmailTemplate(message.copy.subject, message.values, appointmentEmailPlaceholders).replace(
    /[\r\n]+/g,
    ' '
  )
  const bodyHtml = renderDescription(
    renderEmailTemplate(message.copy.body, markdownValues(message.values), appointmentEmailPlaceholders)
  )
  const bodyText = renderEmailTemplate(message.copy.body, message.values, appointmentEmailPlaceholders)
  const reason =
    message.locale === 'nl'
      ? 'Je ontvangt dit bericht over een afspraak die je hebt geboekt.'
      : 'You received this message about an appointment you booked.'
  const letter = await renderMarketingLetter(
    {
      storeId: message.storeId,
      locale: message.locale,
      copy: message.copy,
      subject,
      bodyHtml,
      bodyText,
      fallback: 'appointment',
      footer: { text: reason, html: renderDescription(reason) },
      context: {
        title: message.values.appointment_title,
        date: message.values.appointment_date,
        url: message.values.appointment_url
      }
    },
    previewHtml
  )
  return { ...letter, locale: message.locale }
}
export async function sendAppointmentWorkflowEmail(
  id: string,
  message: AppointmentWorkflowMessage & { storeId: string }
) {
  const letter = await renderAppointmentWorkflowMessage(message)
  const result = await sendRenderedPortalEmail({
    to: message.email,
    subject: letter.subject,
    text: letter.body,
    ...inlineLetterImages(letter.html),
    idempotencyKey: 'appointment-workflow:' + id
  })
  if (!result?.id) {
    throw new Error('Email transport did not return a delivery ID')
  }
  return result.id
}
