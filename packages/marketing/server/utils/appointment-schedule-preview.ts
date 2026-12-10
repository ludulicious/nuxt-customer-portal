import { emailTemplateContent } from './email-layouts'
import { applyTemplateHtml } from '../../shared/letter-design'
import {
  appointmentStarters,
  portalAppointmentStarterId,
  portalAppointmentStarter
} from '../../shared/appointment-samples'
import { createError } from 'h3'
import { checkoutFormLanguages } from '@nuxt-customer-portal/products/server/utils/checkout-forms'
import type { ProductData } from '@nuxt-customer-portal/products/shared/types'
import { appointmentEmailExamples } from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { selectEmail } from './email-content'
import { formatAppointmentWorkflowDate, renderAppointmentWorkflowMessage } from './appointment-workflow-email'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type {
  AppointmentSchedulePreview,
  AppointmentSchedulePreviewInput,
  ScheduleEmailPreview,
  ScheduleEmailPreviewInput
} from '../../shared/appointment-schedule-preview'

function invalidPreview(field: 'appointment' | 'booking' | 'timezone', code: string) {
  return createError({ statusCode: 400, message: 'Invalid schedule preview', data: { field, code } })
}

export async function previewAppointmentSchedule(
  input: AppointmentSchedulePreviewInput
): Promise<AppointmentSchedulePreview> {
  const [zone] = await rows('SELECT name FROM pg_timezone_names WHERE name=$1', [input.timezone])
  if (!zone) {
    throw invalidPreview('timezone', 'invalidTimezone')
  }

  // Try the UTC offsets on each side of the wall time. A gap has no matches and
  // a repeated wall time has two. Use the same timezone database as delivery.
  const [appointment, booking] = await rows<{ choices: Date[] }>(
    `SELECT ARRAY(
       SELECT DISTINCT candidate.instant
       FROM unnest(ARRAY[-36,0,36]) AS sample(hours)
       CROSS JOIN LATERAL (
         SELECT (wall.local_at AT TIME ZONE $2) + make_interval(hours => sample.hours) AS instant
       ) probe
       CROSS JOIN LATERAL (
         SELECT (wall.local_at - ((probe.instant AT TIME ZONE $2) - (probe.instant AT TIME ZONE 'UTC')))
           AT TIME ZONE 'UTC' AS instant
       ) candidate
       WHERE (candidate.instant AT TIME ZONE $2)=wall.local_at
       ORDER BY candidate.instant
     ) AS choices
     FROM unnest($1::timestamp[]) WITH ORDINALITY AS wall(local_at, position)
     ORDER BY wall.position`,
    [[input.appointment, input.booking || null], input.timezone]
  )
  const appointmentChoices = appointment?.choices ?? []
  const bookingChoices = booking?.choices ?? []
  const appointmentAt = input.appointmentOccurrence === 'earlier' ? appointmentChoices[0] : appointmentChoices.at(-1)
  const bookingAt = input.bookingOccurrence === 'earlier' ? bookingChoices[0] : bookingChoices.at(-1)
  if (!appointmentAt) {
    throw invalidPreview('appointment', 'nonexistentTime')
  }
  if (input.booking && !bookingAt) {
    throw invalidPreview('booking', 'nonexistentTime')
  }
  if (bookingAt && bookingAt >= appointmentAt) {
    throw invalidPreview('booking', 'bookingMustPrecedeAppointment')
  }

  const scheduled = await rows<{ index: number; scheduled_at: Date | null }>(
    `SELECT (step.position-1)::int AS index,
       CASE WHEN step.timing->>'reference'='booking' THEN $2::timestamptz
         ELSE marketing.appointment_reminder_due($1::timestamptz,$3,
           (step.timing->'duration'->>'days')::int,
           (step.timing->'duration'->>'hours')::int,
           (step.timing->'duration'->>'minutes')::int)
       END AS scheduled_at
     FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS step(timing,position)
     ORDER BY scheduled_at NULLS FIRST,step.position`,
    [appointmentAt, bookingAt ?? null, input.timezone, JSON.stringify(input.timings)]
  )
  return {
    appointmentAt: appointmentAt.toISOString(),
    appointmentChoices: appointmentChoices.map((date) => date.toISOString()),
    bookingChoices: bookingChoices.map((date) => date.toISOString()),
    steps: scheduled.map(({ index, scheduled_at }) => ({
      index,
      scheduledAt: scheduled_at?.toISOString() ?? null,
      skipped: !!(bookingAt && scheduled_at && scheduled_at < bookingAt)
    }))
  }
}

interface PreviewEmailSource {
  copy: EmailSnapshot
  html?: string | null
  content: ProductData['content'] | null
}

async function scheduleEmailSource(storeId: string, source: ScheduleEmailPreviewInput['source']) {
  if (source.kind !== 'published') {
    const starter =
      source.emailId === portalAppointmentStarterId
        ? portalAppointmentStarter(await emailTemplateContent(storeId, 'appointment'))
        : appointmentStarters.find((s) => s.id === source.emailId)
    if (starter) {
      const [product] = source.productId
        ? await rows<{ content: ProductData['content'] }>(
            `SELECT data->'content' AS content FROM products.product WHERE store_id=$1 AND id=$2`,
            [storeId, source.productId]
          )
        : []
      return { copy: starter.copy, content: product?.content ?? null }
    }
  }
  const [email] =
    source.kind === 'published'
      ? await rows<PreviewEmailSource>(
          `SELECT (v.steps->$4::int)->'copy' AS copy,p.data->'content' AS content FROM marketing.workflow w
           JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.store_id=w.store_id AND v.revision=$3
           LEFT JOIN products.product p ON p.id=v.appointment_trigger->>'productId' AND p.store_id=w.store_id
           WHERE w.store_id=$1 AND w.id=$2 AND w.kind='appointment'`,
          [storeId, source.workflowId, source.revision, source.index]
        )
      : await rows<PreviewEmailSource>(
          `SELECT e.copy,e.html,p.data->'content' AS content FROM marketing.email_definition e
           LEFT JOIN products.product p ON p.store_id=e.store_id AND p.id=$3
           WHERE e.store_id=$1 AND e.id=$2 AND e.kind='appointment' AND ($3::text IS NULL OR p.id IS NOT NULL)`,
          [storeId, source.emailId, source.productId ?? null]
        )
  if (!email?.copy) {
    throw createError({ statusCode: 404, message: 'Appointment email not found' })
  }
  return { ...email, copy: applyTemplateHtml(email.copy, email.html, 'appointment') }
}

export async function previewScheduledEmail(
  storeId: string,
  input: ScheduleEmailPreviewInput
): Promise<ScheduleEmailPreview> {
  const [email, { defaultLocale }] = await Promise.all([
    scheduleEmailSource(storeId, input.source),
    checkoutFormLanguages(storeId)
  ])
  const at = new Date(input.appointmentAt)
  const render = (requestedLocale: Locale) => {
    const copy = selectEmail(email.copy, requestedLocale, defaultLocale)
    const locale = copy === email.copy.nl ? 'nl' : 'en'
    const title =
      email.content?.[requestedLocale]?.title ||
      email.content?.[defaultLocale]?.title ||
      (requestedLocale === 'nl' ? 'Online consult' : appointmentEmailExamples.appointment_title)
    return renderAppointmentWorkflowMessage({
      storeId,
      email: appointmentEmailExamples.contact_email,
      locale,
      copy,
      values: {
        ...appointmentEmailExamples,
        appointment_title: title,
        appointment_date: formatAppointmentWorkflowDate(at, input.timezone, locale)
      }
    })
  }
  const [en, nl] = await Promise.all([render('en'), render('nl')])
  return { en, nl }
}
