import { z } from 'zod'
import type { Terms } from './agreement'
import { periodEnd } from './subscription-period'

export const renewalStatuses = [
  'scheduled',
  'processing',
  'past_due',
  'paid',
  'refunded',
  'partial',
  'free',
  'suspended',
  'cancelled'
] as const
export type RenewalStatus = (typeof renewalStatuses)[number]

export const renewalFilters = z
  .object({
    customer: z.string().trim().max(200).default(''),
    product: z.string().trim().max(200).default(''),
    status: z.enum([...renewalStatuses, 'all']).default('all'),
    from: z.iso.date().optional(),
    through: z.iso.date().optional()
  })
  .refine((f) => !f.from || !f.through || f.from <= f.through, { path: ['through'], message: 'Invalid date range' })

export type RenewalActivity = {
  at: string
  kind: 'failed' | 'missing' | 'paid' | 'failure' | 'reminder' | 'final' | 'free' | 'suspended' | 'abandoned'
}
export interface Renewal {
  subscription: string
  customer: string
  product: string
  due: string
  amount: number
  currency: string
  status: RenewalStatus
  nextAttempt?: string
  deadline?: string
  periodEnd?: string
  invoice?: { id: string; number: string }
  activity: RenewalActivity[]
}
export interface RenewalPage {
  items: Renewal[]
  total: number
  pageSize: number
}

export function projectedDates(due: string, interval: Terms['interval'], anchor: number | null, renew: boolean) {
  if (interval === 'free') {
    return []
  }
  const dates = [due]
  const day = anchor ?? new Date(due).getUTCDate()
  while (renew && dates.length < 3) {
    dates.push(periodEnd(dates.at(-1)!, interval, day))
  }
  return dates
}
