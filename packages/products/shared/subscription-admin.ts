import { z } from 'zod'
import type { Subscription, Agreement, Terms } from './agreement'
import type { BillingInvoice } from './subscription-billing'

export const adminCommand = z.object({
  organizationId: z.string().min(1),
  family: z.string().min(1),
  revision: z.number().int().min(0),
  action: z.enum(['assign', 'suspend', 'restore', 'extend', 'cancel', 'rights', 'retry']),
  version: z.string(),
  productId: z.string(),
  reason: z.string().trim().min(1).max(500),
  days: z.number().int().min(1).max(365),
  amount: z.number().int().positive().max(99999999).nullable(),
  rights: z.string().trim().max(2000)
})
export interface AdminRow extends Subscription {
  usage: import('./subscription-usage').Summary[]
  name: string
  failed: boolean
  invoices: BillingInvoice[]
  history: {
    reason: string
    actor: { original: string; effective: string }
    date: string
    before: string
    after: string
    previous: Terms | null
    current: Terms
  }[]
}
export function recurringMetrics(items: Agreement[], now: number) {
  const revenue: Record<string, number> = {}
  let paid = 0,
    free = 0,
    trials = 0,
    arrears = 0,
    renewals = 0
  for (const item of items) {
    const t = item.terms
    if (item.status === 'active' && item.end && Date.parse(item.end) > now && t.amount > 0) {
      paid++
      if (t.renew && !item.scheduled) {
        revenue[t.currency] = (revenue[t.currency] ?? 0) + t.amount * (t.interval === 'year' ? 1 : 12)
        if (Date.parse(item.end) <= now + 30 * 86400000) {
          renewals++
        }
      }
    }
    if (item.status === 'trialing') {
      trials++
    }
    if (item.status === 'free') {
      free++
    }
    if (item.status === 'past_due') {
      arrears++
    }
  }
  return { paid, free, trials, arrears, renewals, revenue }
}
export interface AdminOverview {
  organizations: { label: string; value: string }[]
  plans: Terms[]
  metrics: ReturnType<typeof recurringMetrics> & { converted: number; churn: number }
}
