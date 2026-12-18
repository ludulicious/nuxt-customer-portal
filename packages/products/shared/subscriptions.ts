import { z } from 'zod'
import type { Product } from './types'

export const planSchema = z.object({
  family: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  intervals: z.enum(['month', 'year', 'both']),
  annual: z.record(z.string().regex(/^[A-Z]{3}$/), z.number().int().positive().max(99999999)),
  rights: z.array(z.string().trim().min(1).max(100)).max(100),
  trialDays: z.number().int().min(0).max(730),
  requireCard: z.boolean(),
  reminderDays: z.number().int().min(0).max(729),
  renew: z.boolean(),
  changes: z.boolean(),
  fallback: z.string().trim().max(120),
  graceDays: z.number().int().min(0).max(60),
  options: z.record(z.string().max(80), z.string().max(500)).optional()
})
export type Plan = z.infer<typeof planSchema>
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
    graceDays: 3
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
