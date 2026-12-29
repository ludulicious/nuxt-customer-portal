import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import type { Product, Locale, Price, ProductData } from '../../shared/types'
import type { Store } from './access'
import type { Terms } from '../../shared/agreement'
import { planPrices } from '../../shared/subscriptions'
import { planLabels, subscriptionBenefits } from '../../shared/subscription-benefits'

type PlanStore = Pick<Store, 'enabled' | 'default_locale' | 'mode' | 'currencies'>

export function productTerms(
  product: ProductData & Pick<Product, 'id' | 'prices'>,
  store: PlanStore,
  locale: Locale
): Terms[] {
  const p = product.subscription
  if (!p || product.type !== 'subscription' || product.status !== 'published' || !store.enabled) {
    return []
  }
  const rightLabels = planLabels(product.content, p.rights)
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
        rightLabels,
        version,
        taxCode: product.taxCode,
        title: product.content[locale].title || product.content[store.default_locale].title,
        productId: product.id
      }
    })
}

// Older renewable agreements only carry the agreed fallback slug.
export async function publishedFallback(terms: Terms, storeId: string, mode: Store['mode'], tx: PoolClient) {
  const {
    rows: [row]
  } = await tx.query<{ id: string; data: ProductData; price: Price; locale: Locale }>(
    `SELECT p.id,p.data,s.default_locale AS locale,
       json_build_object('id',r.id,'amount',r.amount,'currency',r.currency,'taxBehavior',r.tax_behavior) AS price
     FROM products.product p JOIN products.store s ON s.organization_id=p.store_id
     JOIN products.price r ON r.product_id=p.id AND r.active AND r.offer_id IS NULL
     WHERE p.store_id=$1 AND p.slug=$2 AND p.data->>'isFree'='true' AND r.amount=0
       AND p.data#>>'{subscription,family}'=$3
     ORDER BY r.currency LIMIT 1 FOR SHARE OF p,r`,
    [storeId, terms.fallback, terms.family]
  )
  if (!row) {
    return undefined
  }
  const [target] = productTerms(
    { ...row.data, id: row.id, prices: [row.price] },
    { enabled: true, mode, default_locale: row.locale, currencies: [] },
    row.locale
  )
  return target?.interval === 'free' ? target : undefined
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
      benefits: subscriptionBenefits(t, locale),
      trialDays: t.trialDays,
      requireCard: t.requireCard,
      renew: t.renew,
      changes: t.changes,
      available: true,
      purchaseUrl:
        origin +
        '/store/checkout/' +
        encodeURIComponent(product.slug) +
        '?' +
        new URLSearchParams({ plan: t.productId, version: t.version, locale }).toString()
    }))
}
