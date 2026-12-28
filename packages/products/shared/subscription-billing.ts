import type { Agreement, Terms } from './agreement'

export interface BillingInvoice {
  id: string
  number: string
  date: string
  currency: string
  total: number
  tax: number
  paid: number
  refunded: number
  credited: number
  status: string
  url: string | null
}
export function matchesPrice(
  terms: Terms,
  price: {
    unit_amount: number | null
    currency: string
    recurring: { interval: string; interval_count?: number } | null
    tax_behavior?: string | null
  }
) {
  return (
    terms.amount === price.unit_amount &&
    terms.currency === price.currency.toUpperCase() &&
    terms.interval === price.recurring?.interval &&
    (price.recurring?.interval_count ?? 1) === 1 &&
    (!price.tax_behavior || price.tax_behavior === terms.taxBehavior)
  )
}
export function settlement(
  data: Agreement,
  status: string,
  paid: boolean,
  start: string,
  end: string,
  now: number
): Agreement {
  if (['canceled', 'incomplete_expired'].includes(status)) {
    return { ...data, status: 'cancelled', end: new Date(now).toISOString(), scheduled: undefined }
  }
  if (status === 'active' && paid) {
    return { ...data, start, end, status: 'active', graceEnd: undefined }
  }
  if (['past_due', 'unpaid', 'paused'].includes(status)) {
    const graceEnd =
      data.graceEnd ?? new Date(Date.parse(data.end || start) + data.terms.graceDays * 86400000).toISOString()
    if (data.suspendedFrom) {
      // Reconciliation must not lift a manual suspension during the grace period.
      return { ...data, status: 'suspended', suspendedFrom: 'past_due', graceEnd }
    }
    return { ...data, status: Date.parse(graceEnd) > now && data.end ? 'past_due' : 'suspended', graceEnd }
  }
  return data
}
