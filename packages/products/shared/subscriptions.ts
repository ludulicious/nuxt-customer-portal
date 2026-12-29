import { z } from 'zod'
import type { Product } from './types'

const amounts = z.record(z.string().regex(/^[A-Z]{3}$/), z.number().int().positive().max(99999999))
const days = z.array(z.number().int().positive()).max(59).optional()

export const planSchema = z.object({
  family: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  intervals: z.enum(['month', 'year', 'both']),
  annual: amounts,
  inactivePrices: amounts.optional(),
  rights: z.array(z.string().trim().min(1).max(100)).max(100),
  trialDays: z.number().int().min(0).max(730),
  requireCard: z.boolean(),
  reminderDays: z.number().int().min(0).max(729),
  renew: z.boolean(),
  changes: z.boolean(),
  fallback: z.string().trim().max(120),
  graceDays: z.number().int().min(0).max(60),
  retryDays: days,
  paymentReminderDays: days,
  options: z.record(z.string().max(80), z.string().max(500)).optional()
})
export type Plan = z.infer<typeof planSchema>

export function recoverySchedule(plan: Pick<Plan, 'graceDays' | 'retryDays' | 'paymentReminderDays'>) {
  const beforeDeadline = (values: number[]) =>
    values.filter((day) => day > 0 && day < plan.graceDays).sort((a, b) => a - b)
  return {
    retryDays: beforeDeadline(plan.retryDays ?? [2, 4]),
    paymentReminderDays: beforeDeadline(plan.paymentReminderDays ?? [4, 6])
  }
}
export interface FallbackPlan {
  id: string
  slug: string
  family: string
  title: string
}

// The primary Store price is monthly unless only the annual interval is sold.
// Keep the other interval in product metadata, outside the public offer and agreement.
export function changeIntervals(plan: Plan, prices: { currency: string; amount: number }[], next: Plan['intervals']) {
  if (next === plan.intervals) {
    return
  }
  const primary = Object.fromEntries(prices.map((p) => [p.currency, p.amount]))
  const monthly = plan.intervals === 'year' ? (plan.inactivePrices ?? {}) : primary
  const yearly =
    plan.intervals === 'year' ? primary : plan.intervals === 'both' ? plan.annual : (plan.inactivePrices ?? {})
  const active = next === 'year' ? yearly : monthly
  const inactive = next === 'year' ? monthly : yearly
  for (const price of prices) {
    price.amount = active[price.currency] ?? 0
  }
  plan.annual = next === 'both' ? yearly : {}
  plan.inactivePrices =
    next === 'both'
      ? undefined
      : Object.fromEntries(
          Object.entries(inactive).filter(
            ([, amount]) => Number.isSafeInteger(amount) && amount > 0 && amount <= 99999999
          )
        )
  plan.intervals = next
}
export function newPlan(): Plan {
  return {
    family: '',
    intervals: 'month',
    annual: {},
    rights: [],
    trialDays: 0,
    requireCard: true,
    reminderDays: 0,
    renew: true,
    changes: true,
    fallback: '',
    graceDays: 7
  }
}

export function planPrices(product: Pick<Product, 'subscription' | 'prices' | 'isFree'>) {
  const plan = product.subscription
  if (!plan) {
    return []
  }
  return product.prices.flatMap<{
    amount: number
    currency: string
    taxBehavior: 'inclusive' | 'exclusive'
    interval: 'free' | 'month' | 'year'
  }>((p) => {
    const entry = { currency: p.currency, taxBehavior: p.taxBehavior, amount: p.amount }
    if (product.isFree) {
      return [{ ...entry, interval: 'free' as const, amount: 0 }]
    }
    return [
      { ...entry, interval: plan.intervals === 'year' ? ('year' as const) : ('month' as const) },
      ...(plan.intervals === 'both' ? [{ ...entry, interval: 'year' as const, amount: plan.annual[p.currency]! }] : [])
    ]
  })
}
