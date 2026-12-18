import { createHash } from 'node:crypto'
import type { Product, Locale } from '../../shared/types'
import type { Store } from './access'
import type { Terms } from '../../shared/agreement'
import { planPrices } from '../../shared/subscriptions'

export function productTerms(product: Product, store: Store, locale: Locale): Terms[] {
  const p = product.subscription
  if (!p || product.type !== 'subscription' || product.status !== 'published' || !store.enabled) {
    return []
  }
  const settings = {
    family: p.family,
    rights: p.rights,
    trialDays: p.trialDays,
    requireCard: p.requireCard,
    reminderDays: p.reminderDays,
    renew: p.renew,
    changes: p.changes,
    fallback: p.fallback,
    graceDays: p.graceDays
  }
  return planPrices(product)
    .filter((price) => price.interval === 'free' || (store.currencies.includes(price.currency) && price.amount > 0))
    .map((price) => {
      const version = createHash('sha256')
        .update(JSON.stringify([product.id, product.taxCode, settings, price, store.mode]))
        .digest('hex')
      return {
        ...settings,
        ...price,
        version,
        taxCode: product.taxCode,
        title: product.content[locale].title || product.content[store.default_locale].title,
        productId: product.id
      }
    })
}
export function publicPlans(product: Product, store: Store, locale: Locale, origin: string, currency?: string) {
  return productTerms(product, store, locale)
    .filter((t) => t.interval === 'free' || (store.online_payment && (!currency || t.currency === currency)))
    .map((t) => ({
      family: t.family,
      version: t.version,
      amount: t.amount,
      currency: t.currency,
      interval: t.interval,
      taxBehavior: t.taxBehavior,
      rights: t.rights,
      trialDays: t.trialDays,
      requireCard: t.requireCard,
      renew: t.renew,
      changes: t.changes,
      available: true,
      purchaseUrl:
        origin + '/subscriptions?' + new URLSearchParams({ plan: t.productId, version: t.version, locale }).toString()
    }))
}
