import { createError } from 'h3'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type {
  AppointmentSchedulePreview,
  AppointmentSchedulePreviewInput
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
