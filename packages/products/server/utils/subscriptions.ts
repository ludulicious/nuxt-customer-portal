import { createError, type H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { requireFeatureAccess, type PortalSession } from '@nuxt-customer-portal/core/server/portal'
import { productsFeature } from '../../shared/feature'
import { productTerms } from './subscription-catalog'
import { getProduct } from './catalog'
import type { Store } from './access'
import { conflict, type Actor } from './subscription-ledger'
import type { Terms } from '../../shared/agreement'

export * from './subscription-ledger'

export function actor(session: PortalSession): Actor {
  const s = session as PortalSession & { session?: { impersonatedBy?: string }; impersonatedBy?: string }
  return { effective: s.user.id, original: s.session?.impersonatedBy || s.impersonatedBy || s.user.id }
}
export async function manager(event: H3Event) {
  const ctx = await requireFeatureAccess(event, productsFeature.policy, 'read')
  if (ctx.organizationType !== 'CLIENT' || !['admin', 'owner'].includes(ctx.role!)) {
    throw createError({ statusCode: 403, message: 'Organization manager required' })
  }
  return ctx
}
export async function resolveTerms(store: Store, productId: string, version: string, tx: PoolClient) {
  await tx.query('SELECT id FROM products.product WHERE id=$1 AND store_id=$2 FOR SHARE', [
    productId,
    store.organization_id
  ])
  const product = await getProduct(store.organization_id, productId, false, tx)
  const terms: Terms =
    productTerms(product, store, store.default_locale).find((t) => t.version === version) ??
    conflict('Offer no longer available')
  if (!terms.renew && terms.interval !== 'free' && terms.fallback) {
    terms.fallbackTerms = await fallbackOffer(terms, store, tx)
  }
  return terms
}
export async function fallbackOffer(terms: Terms, store: Store, tx: PoolClient) {
  await tx.query('SELECT id FROM products.product WHERE store_id=$1 AND slug=$2 FOR SHARE', [
    store.organization_id,
    terms.fallback
  ])
  const product = await getProduct(store.organization_id, terms.fallback, true, tx)
  const [target] = productTerms(product, { ...store, enabled: true }, store.default_locale)
  if (!target || target.family !== terms.family || target.interval !== 'free') {
    conflict('Invalid fallback')
  }
  return target
}
