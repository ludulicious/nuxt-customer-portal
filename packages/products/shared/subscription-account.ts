import type { Agreement, Terms } from './agreement'

export interface PlanChoice {
  key: string
  label: string
  options: string[]
}
export interface AccountPlan {
  usage: import('./subscription-usage').Summary[]
  rights: string[]
  benefits: string[]
  family: string
  revision: number
  data: Omit<Agreement, 'billing' | 'previousFree'>
  invoices: import('./subscription-billing').BillingInvoice[]
  awaitingPayment: boolean
  nextAttempt?: string
  canPay: boolean
  failed: boolean
}
export interface SubscriptionAccount {
  prices?: Record<string, { tax: number; total: number }>
  billing?: { name: string; address: string | null; vatNumber: string | null }
  organizationId: string
  plans: Terms[]
  overriddenVersions?: string[]
  subscriptions: AccountPlan[]
  choices: PlanChoice[]
  mode: string
}
export interface ChangePreview {
  url?: string | null
  at: string
  amount: number
  currency: string
  target: Terms | null
  date: number
  immediate: boolean
}
export function nextCharge(data: AccountPlan['data']) {
  if (!data.end || data.upgrade || !['active', 'trialing'].includes(data.status)) {
    return null
  }
  if (data.scheduled) {
    return data.scheduled.terms?.interval !== 'free' ? data.scheduled.terms : null
  }
  return data.status === 'trialing' || data.terms.renew ? data.terms : null
}

// Keep the signed price even if the current product was repriced or unlisted.
export function changePlans(subscription: AccountPlan, plans: Terms[]) {
  const { data, awaitingPayment } = subscription
  const { terms } = data
  if (
    !terms.changes ||
    awaitingPayment ||
    data.scheduled ||
    data.upgrade ||
    !['free', 'active', 'trialing'].includes(data.status)
  ) {
    return []
  }
  const alternatives = plans.filter(
    (plan) =>
      plan.family === terms.family &&
      (plan.interval === 'free' || plan.currency === terms.currency) &&
      (plan.productId !== terms.productId || plan.interval !== terms.interval)
  )
  return alternatives.length ? [terms, ...alternatives] : []
}

export function upgradeNow(data: AccountPlan['data'], target: Terms) {
  return (
    data.status === 'active' &&
    target.interval !== 'free' &&
    target.interval === data.terms.interval &&
    target.currency === data.terms.currency &&
    target.amount > data.terms.amount
  )
}
