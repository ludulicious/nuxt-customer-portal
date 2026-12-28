import type { Agreement, Terms } from './agreement'

export function trialLength(terms: Terms, previous?: Agreement) {
  return terms.interval === 'free' || previous?.trialUsed ? 0 : terms.trialDays
}
export function trialCharge(data: Agreement) {
  if (data.status !== 'trialing') {
    return null
  }
  const terms = data.scheduled ? data.scheduled.terms : data.terms
  return terms && terms.interval !== 'free' ? terms : null
}
export function trialReminder(data: Agreement, now: number) {
  if (!trialCharge(data) || !data.end || !data.terms.reminderDays) {
    return false
  }
  const remaining = Date.parse(data.end) - now
  return remaining > 0 && remaining <= data.terms.reminderDays * 86400000
}
export const subscriptionNotice = {
  id: 'subscription-notice',
  labelKey: 'products.subscriptionNotice',
  defaults: {
    en: {
      subject: '{{action}} · {{product}}',
      body: '{{action}}\n\n**{{product}}** · {{amount}} · {{date}}\n\n[Manage your subscription, payment method or cancellation]({{url}}).',
      footer: 'Check your account for current billing details.'
    },
    nl: {
      subject: '{{action}} · {{product}}',
      body: '{{action}}\n\n**{{product}}** · {{amount}} · {{date}}\n\n[Beheer je abonnement, betaalmethode of opzegging]({{url}}).',
      footer: 'Bekijk je account voor de actuele factuurgegevens.'
    }
  },
  placeholders: ['action', 'product', 'amount', 'date', 'url'].map((key) => ({
    key,
    labelKey: 'products.subscriptionNotice',
    example: key
  }))
}
