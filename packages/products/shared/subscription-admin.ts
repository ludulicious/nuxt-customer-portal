import { z } from 'zod'
import { canRestore, type Subscription, type Agreement, type Terms } from './agreement'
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
export type AdminAction = z.infer<typeof adminCommand>['action']

export function adminActions(data?: Agreement, now = Date.now()): AdminAction[] {
  if (!data) {
    return ['assign']
  }
  const actions: AdminAction[] = []
  if (data.billing) {
    actions.push('retry')
    if (
      data.end &&
      Date.parse(data.end) > now &&
      ['active', 'trialing'].includes(data.status) &&
      !data.scheduled &&
      !data.upgrade
    ) {
      actions.push('assign')
    }
  } else if (['cancelled', 'free', 'expired', 'pending'].includes(data.status)) {
    actions.push('assign')
  }
  if (data.status === 'trialing' && data.end && Date.parse(data.end) > now) {
    actions.push('extend')
  }
  if (['active', 'trialing', 'free', 'past_due'].includes(data.status)) {
    actions.push('suspend')
  }
  if (canRestore(data, now)) {
    actions.push('restore')
  }
  if (!['pending', 'cancelled', 'expired'].includes(data.status)) {
    actions.push('cancel', 'rights')
  }
  return actions
}

export function parseRights(value: string) {
  return value
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
}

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
  let nextRenewal: { date: string; product: string } | null = null
  let paid = 0,
    free = 0,
    trials = 0,
    arrears = 0,
    renewals = 0
  for (const item of items) {
    const t = item.terms
    if (item.status === 'active' && item.end && Date.parse(item.end) > now && t.amount > 0) {
      paid++
      if (t.renew && (!item.scheduled || (item.scheduled.terms && item.scheduled.terms.interval !== 'free'))) {
        revenue[t.currency] = (revenue[t.currency] ?? 0) + t.amount * (t.interval === 'year' ? 1 : 12)
        if (!nextRenewal || Date.parse(item.end) < Date.parse(nextRenewal.date)) {
          nextRenewal = { date: item.end, product: (item.scheduled?.terms ?? t).title }
        }
        if (Date.parse(item.end) <= now + 30 * 86400000) {
          renewals++
        }
      }
    }
    if (item.status === 'trialing' && item.end && Date.parse(item.end) > now) {
      trials++
    }
    if (item.status === 'free') {
      free++
    }
    if (item.status === 'past_due') {
      arrears++
    }
  }
  return { paid, free, trials, arrears, renewals, revenue, nextRenewal }
}
export interface AdminOverview {
  mode: Subscription['mode']
  organizations: { label: string; value: string }[]
  plans: Terms[]
  metrics: ReturnType<typeof recurringMetrics> & { converted: number; churn: number }
}
