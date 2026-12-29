import type { Plan } from './subscriptions'
import type { Locale, RightLabel } from './types'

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
export interface Terms extends Omit<Plan, 'annual' | 'intervals' | 'options' | 'inactivePrices'> {
  rightLabels?: Partial<Record<Locale, RightLabel[]>>
  fallbackTerms?: Terms
  productId: string
  version: string
  title: string
  interval: 'free' | 'month' | 'year'
  amount: number
  currency: string
  taxBehavior: 'inclusive' | 'exclusive'
  taxCode: string
}
export interface PortalBilling {
  storeId: string
  locale: Locale
  email: string
  address: string
  name: string
  vat?: string
  rate: number
  issueInvoices: boolean
  method?: string
  invoiceId?: string
  anchor?: number
  intent?: string
  recovery?: { retryDays: number[]; paymentReminderDays: number[]; nextAttempt?: string }
  action?: { kind: 'upgrade' | 'recover' | 'method'; amount: number; start: string }
}
export interface Agreement {
  terms: Terms
  status: Status
  start: string
  end: string | null
  trialUsed: boolean
  previousFree?: Agreement
  billing?: {
    portal?: PortalBilling
    setup?: string
    checkout: string
    payer?: string
    customer?: string
  }
  upgrade?: Terms
  scheduled?: { at: string; terms: Terms | null; choices: Record<string, string> }
  graceEnd?: string
  paymentFallbackAt?: string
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
function withinAccessPeriod(data: Agreement, status: Status, now: number) {
  if (status === 'free') {
    return true
  }
  const until = status === 'past_due' ? data.graceEnd : data.end
  return ['active', 'trialing', 'past_due'].includes(status) && !!until && Date.parse(until) > now
}

export function canRestore(data: Agreement, now: number) {
  return data.status === 'suspended' && !!data.suspendedFrom && withinAccessPeriod(data, data.suspendedFrom, now)
}

export function effectiveRights(data: Agreement, now = Date.now()) {
  if (data.status === 'pending' && data.previousFree) {
    return data.previousFree.terms.rights
  }
  return withinAccessPeriod(data, data.status, now) ? data.terms.rights : []
}
export function lifecycle(
  data: Agreement,
  action: 'suspend' | 'restore' | 'cancel' | 'extend',
  now: number,
  days = 0
): Agreement {
  if (action === 'suspend' && ['free', 'active', 'past_due', 'trialing'].includes(data.status)) {
    return { ...data, status: 'suspended', suspendedFrom: data.status }
  }
  if (action === 'restore' && data.suspendedFrom && canRestore(data, now)) {
    return { ...data, status: data.suspendedFrom, suspendedFrom: undefined }
  }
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
    if (data.end && Date.parse(data.end) > now) {
      return { ...data, scheduled: { at: data.end, terms: null, choices: {} } }
    }
    return { ...data, status: 'cancelled', end: new Date(now).toISOString(), scheduled: undefined }
  }
  throw new Error('Invalid subscription transition')
}

export function freeAgreement(previous: Agreement | undefined, terms: Terms, now: number): Agreement {
  if (
    terms.interval !== 'free' ||
    terms.amount !== 0 ||
    terms.trialDays ||
    terms.fallback ||
    (previous && previous.terms.family !== terms.family)
  ) {
    throw new Error('Invalid free plan')
  }
  return {
    terms,
    status: 'free',
    start: new Date(now).toISOString(),
    end: null,
    trialUsed: previous?.trialUsed ?? false
  }
}
export function applyBoundary(data: Agreement, now: number): Agreement | null {
  if (data.scheduled && Date.parse(data.scheduled.at) <= now) {
    const { at, terms } = data.scheduled
    if (terms?.interval === 'free') {
      return freeAgreement(data, terms, Date.parse(at))
    }
    if (!terms) {
      return { ...data, end: at, scheduled: undefined, status: 'cancelled' }
    }
  }
  if (data.status === 'past_due' && data.graceEnd && Date.parse(data.graceEnd) <= now) {
    if (data.terms.fallbackTerms) {
      return {
        ...freeAgreement(data, data.terms.fallbackTerms, Date.parse(data.graceEnd)),
        paymentFallbackAt: data.graceEnd
      }
    }
    return { ...data, status: 'suspended' }
  }
  if (data.end && Date.parse(data.end) <= now && ['active', 'trialing'].includes(data.status)) {
    return { ...data, status: 'expired' }
  }
  return null
}
