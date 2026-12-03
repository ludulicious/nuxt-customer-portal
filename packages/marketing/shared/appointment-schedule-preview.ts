import { z } from 'zod'
import { isValidTimezone } from '@nuxt-customer-portal/core/shared/timezone'
import { appointmentTimingSchema } from './workflow-timing'

const localMinute = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => {
    const [date, time] = value.split('T')
    return (
      !!date &&
      date >= '0001-01-01' &&
      z.iso.date().safeParse(date).success &&
      z.iso.time({ precision: -1 }).safeParse(time).success
    )
  })
const occurrence = z.enum(['earlier', 'later']).default('later')

export const appointmentSchedulePreviewSchema = z.object({
  appointment: localMinute,
  booking: z.union([z.literal(''), localMinute]).default(''),
  timezone: z.string().max(80).refine(isValidTimezone),
  appointmentOccurrence: occurrence,
  bookingOccurrence: occurrence,
  timings: z.array(appointmentTimingSchema).min(1).max(20)
})

export type AppointmentSchedulePreviewInput = z.infer<typeof appointmentSchedulePreviewSchema>
export interface AppointmentSchedulePreview {
  appointmentAt: string
  appointmentChoices: string[]
  bookingChoices: string[]
  steps: { index: number; scheduledAt: string | null; skipped: boolean }[]
}
