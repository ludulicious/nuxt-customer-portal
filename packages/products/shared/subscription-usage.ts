import { z } from 'zod'
import { effectiveRights, type Scope, type Subscription } from './agreement'

export const metricSchema = z.object({
  name: z.string().min(1).max(100),
  unit: z.string().max(40),
  consumed: z.number().nonnegative().nullable(),
  allowance: z.union([z.number().nonnegative(), z.literal('unlimited'), z.null()]),
  outcome: z.enum(['allow', 'warn', 'block']).optional(),
  threshold: z.number().nonnegative().optional()
})
export type UsageMetric = z.infer<typeof metricSchema>
export interface UsageContext extends Scope {
  rights: string[]
  start: string
  reset: string
  version: string
}
export interface Summary extends UsageMetric {
  source: string
  remaining: number | null
  reset: string
  unavailable: boolean
}
export function monthlyPeriod(start: string, now: number) {
  const anchor = new Date(start)
  const today = new Date(now)
  const boundary = (offset: number) => {
    const d = new Date(start)
    d.setUTCMonth(anchor.getUTCMonth() + offset, 1)
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
    d.setUTCDate(Math.min(anchor.getUTCDate(), last))
    return d
  }
  let offset = (today.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + today.getUTCMonth() - anchor.getUTCMonth()
  if (boundary(offset).getTime() > now) {
    offset--
  }
  return { start: boundary(offset).toISOString(), reset: boundary(offset + 1).toISOString() }
}
export function usageContext(record: Subscription, now: number): UsageContext | null {
  const { organizationId, family, mode, data } = record
  const rights = effectiveRights(data, now)
  if (!rights.length) {
    return null
  }
  const active = data.status === 'pending' && data.previousFree ? data.previousFree : data
  return { organizationId, family, mode, rights, version: active.terms.version, ...monthlyPeriod(active.start, now) }
}

export async function collectUsage(
  source: string,
  context: UsageContext,
  read: (context: UsageContext) => Promise<UsageMetric[]>
): Promise<Summary[]> {
  try {
    const values = metricSchema
      .array()
      .max(100)
      .parse(await read(structuredClone(context)))
    return values.map((m) => ({
      ...m,
      source,
      unavailable: false,
      reset: context.reset,
      remaining: m.consumed !== null && typeof m.allowance === 'number' ? Math.max(0, m.allowance - m.consumed) : null
    }))
  } catch {
    return [
      {
        name: source,
        source,
        unit: '',
        consumed: null,
        allowance: null,
        remaining: null,
        reset: context.reset,
        unavailable: true
      }
    ]
  }
}
export const reached = (metric: Summary) =>
  !metric.unavailable &&
  metric.threshold !== undefined &&
  metric.consumed !== null &&
  metric.consumed >= metric.threshold
