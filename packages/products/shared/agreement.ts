import type { Plan } from './subscriptions'

export const states = [
  'free',
  'pending',
  'trialing',
  'active',
  'past_due',
  'suspended',
  'cancelled',
  'expired'
] as const
export type Status = (typeof states)[number]
export interface Terms extends Omit<Plan, 'annual' | 'intervals' | 'options'> {
  productId: string
  version: string
  title: string
  interval: 'free' | 'month' | 'year'
  amount: number
  currency: string
  taxBehavior: 'inclusive' | 'exclusive'
  taxCode: string
}
export interface Agreement {
  terms: Terms
  status: Status
  start: string
  end: string | null
  trialUsed: boolean
  scheduled?: { at: string; terms: Terms | null; choices: Record<string, string> }
  graceEnd?: string
  suspendedFrom?: Status
}
export interface Scope {
  organizationId: string
  mode: 'sandbox' | 'live'
  family: string
}
export interface Subscription extends Scope {
  id: string
  revision: number
  data: Agreement
}
export function effectiveRights(data: Agreement, now = Date.now()) {
  if (data.status === 'free') return data.terms.rights
  const until = data.status === 'past_due' ? data.graceEnd : data.end
  return ['active', 'trialing', 'past_due'].includes(data.status) && until && Date.parse(until) > now
    ? data.terms.rights
    : []
}
export function lifecycle(
  data: Agreement,
  action: 'suspend' | 'restore' | 'cancel' | 'extend',
  now: number,
  days = 0
): Agreement {
  if (action === 'suspend' && ['free', 'active', 'past_due', 'trialing'].includes(data.status))
    return { ...data, status: 'suspended', suspendedFrom: data.status }
  if (
    action === 'restore' &&
    data.status === 'suspended' &&
    data.suspendedFrom &&
    (!data.end || Date.parse(data.end) > now)
  )
    return { ...data, status: data.suspendedFrom, suspendedFrom: undefined }
  if (
    action === 'extend' &&
    data.status === 'trialing' &&
    data.end &&
    Date.parse(data.end) > now &&
    Number.isInteger(days) &&
    days > 0 &&
    days <= 365
  ) {
    const end = new Date(Date.parse(data.end) + days * 86400000).toISOString()
    return { ...data, end, scheduled: data.scheduled ? { ...data.scheduled, at: end } : undefined }
  }
  if (action === 'cancel' && !['cancelled', 'expired', 'pending'].includes(data.status)) {
    if (data.end && Date.parse(data.end) > now)
      return { ...data, scheduled: { at: data.end, terms: null, choices: {} } }
    return { ...data, status: 'cancelled', end: new Date(now).toISOString(), scheduled: undefined }
  }
  throw new Error('Invalid subscription transition')
}
