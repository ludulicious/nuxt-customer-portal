import { z } from 'zod'
import { isValidTimezone } from '@nuxt-customer-portal/core/shared/timezone'
import { appointmentTimingSchema } from './workflow-timing'
import type { Locale } from './types'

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
const timezone = z.string().max(80).refine(isValidTimezone)

export const appointmentSchedulePreviewSchema = z.object({
  appointment: localMinute,
  booking: z.union([z.literal(''), localMinute]).default(''),
  timezone,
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

export const scheduleEmailPreviewSchema = z.object({
  appointmentAt: z.iso.datetime(),
  timezone,
  source: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('published'),
      workflowId: z.uuid(),
      revision: z.int().min(1).max(2147483647),
      index: z.int().min(0).max(19)
    }),
    z.object({ kind: z.literal('draft'), emailId: z.uuid(), productId: z.uuid().optional() })
  ])
})

export type ScheduleEmailPreviewInput = z.infer<typeof scheduleEmailPreviewSchema>
export type ScheduleEmailPreview = Record<Locale, { locale: Locale; subject: string; html: string }>
