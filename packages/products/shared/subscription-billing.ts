import type { Agreement } from './agreement'
import type { Locale } from './types'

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

export function upgradeDescription(from: string, to: string, locale: Locale) {
  return locale === 'nl'
    ? `Upgrade van ${from} naar ${to} – prijsverschil voor de resterende abonnementsperiode`
    : `Upgrade from ${from} to ${to} – price difference for the rest of the billing period`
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
