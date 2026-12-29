import type { Agreement } from './agreement'
import { recoverySchedule } from './subscriptions'

const day = 86400000

export function nextPaymentAttempt(days: number[], end: string, deadline: string, now: number) {
  // Skip missed attempts after an outage instead of charging several times in a row.
  for (const offset of days) {
    const at = Date.parse(end) + offset * day
    if (at > now && at < Date.parse(deadline)) {
      return new Date(at).toISOString()
    }
  }
}

export function retryableDecline(error?: { code?: string; decline_code?: string; advice_code?: string } | null) {
  if (!error || (error.advice_code && error.advice_code !== 'try_again_later')) {
    return false
  }
  return [
    'insufficient_funds',
    'issuer_not_available',
    'processing_error',
    'try_again_later',
    'generic_decline'
  ].includes(error.decline_code ?? error.code ?? '')
}

export function recoveryNotice(data: Agreement, now: number) {
  if (data.status === 'free' && data.paymentFallbackAt && Date.parse(data.paymentFallbackAt) <= now) {
    return { kind: 'free', date: data.paymentFallbackAt } as const
  }
  if (data.suspendedFrom || !data.end || !data.graceEnd) {
    return
  }
  const date = data.graceEnd
  if (data.status === 'suspended') {
    return { kind: 'suspended', date } as const
  }
  if (
    data.status !== 'past_due' ||
    now < Date.parse(data.end) ||
    now >= Date.parse(date) ||
    data.billing?.portal?.intent
  ) {
    return
  }
  // A retry scheduled for today can still settle the balance in this worker batch.
  const next = data.billing?.portal?.recovery?.nextAttempt
  if (next && Date.parse(next) <= now) {
    return
  }
  const schedule = data.billing?.portal?.recovery ?? recoverySchedule(data.terms)
  const days = schedule.paymentReminderDays
  const elapsed = Math.floor((now - Date.parse(data.end)) / day)
  const offset = days.filter((n) => n <= elapsed).at(-1)
  if (!offset) {
    return { kind: 'failure', date } as const
  }
  return { kind: offset === days.at(-1) ? 'final' : 'reminder', date, offset } as const
}
