import { z } from 'zod'

export function durationMinutes(duration: WorkflowDuration) {
  return duration.days * 1440 + duration.hours * 60 + duration.minutes
}

export function workflowDuration(minutes: number): WorkflowDuration {
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes / 60) % 24, minutes: minutes % 60 }
}

const durationFields = z.object({
  days: z.int().min(0).max(365),
  hours: z.int().min(0).max(23),
  minutes: z.int().min(0).max(59)
})
export type WorkflowDuration = z.infer<typeof durationFields>
export const workflowDurationSchema = durationFields.refine((duration) => durationMinutes(duration) <= 525600, {
  message: 'durationTooLong'
})

export const appointmentTimingSchema = z.discriminatedUnion('reference', [
  z.object({ reference: z.literal('booking') }),
  z.object({
    reference: z.literal('before-start'),
    duration: workflowDurationSchema.refine((duration) => durationMinutes(duration) > 0, {
      message: 'beforeStartRequired'
    })
  })
])

export type AppointmentTiming = z.infer<typeof appointmentTimingSchema>
