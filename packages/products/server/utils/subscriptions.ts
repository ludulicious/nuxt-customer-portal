import { isDeepStrictEqual } from 'node:util'
import { randomUUID, createHash } from 'node:crypto'
import { createError, type H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { requireFeatureAccess, type PortalSession } from '@nuxt-customer-portal/core/server/portal'
import { productsFeature } from '../../shared/feature'
import { planPrices } from '../../shared/subscriptions'
import { effectiveRights, type Agreement, type Terms, type Subscription, type Scope } from '../../shared/agreement'
import type { Product, Locale } from '../../shared/types'
import { rows, transaction } from './database'
import { getProduct, selectCopy } from './catalog'
import type { Store } from './access'

export type Actor = { effective: string; original: string }
export const system: Actor = { effective: 'system', original: 'system' }
export function actor(session: PortalSession): Actor {
  const s = session as PortalSession & { session?: { impersonatedBy?: string }; impersonatedBy?: string }
  return { effective: s.user.id, original: s.session?.impersonatedBy || s.impersonatedBy || s.user.id }
}
export function conflict(message = 'Subscription changed. Refresh and retry.'): never {
  throw createError({ statusCode: 409, message })
}
export async function manager(event: H3Event) {
  const ctx = await requireFeatureAccess(event, productsFeature.policy, 'read')
  if (ctx.organizationType !== 'CLIENT' || !['admin', 'owner'].includes(ctx.role!))
    throw createError({ statusCode: 403, message: 'Organization manager required' })
  return ctx
}
export function productTerms(product: Product, store: Store, locale: Locale): Terms[] {
  const p = product.subscription
  if (!p || product.type !== 'subscription' || product.status !== 'published' || !store.enabled) return []
  const { annual, intervals, options, ...settings } = p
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
        title: selectCopy(product, locale, store.default_locale).title,
        productId: product.id
      }
    })
}
export async function resolveTerms(store: Store, productId: string, version: string, tx: PoolClient) {
  await tx.query('SELECT id FROM products.product WHERE id=$1 AND store_id=$2 FOR SHARE', [
    productId,
    store.organization_id
  ])
  const product = await getProduct(store.organization_id, productId, false, tx)
  return (
    productTerms(product, store, store.default_locale).find((t) => t.version === version) ??
    conflict('Offer no longer available')
  )
}
export interface SubscriptionExtension {
  choices?: (organizationId: string) => Promise<import('../../shared/subscription-account').PlanChoice[]>
  validate?: (
    scope: Scope,
    before: Agreement | null,
    after: Agreement,
    choices: Record<string, string>
  ) => Promise<void>
  changed?: (event: { id: string; scope: Scope; previous: Agreement | null; current: Agreement }) => Promise<void>
}
export const subscriptionExtensions = new Map<string, SubscriptionExtension>()
export function registerSubscriptionExtension(name: string, extension: SubscriptionExtension) {
  if (!name || subscriptionExtensions.has(name)) throw new Error('Duplicate subscription extension')
  subscriptionExtensions.set(name, extension)
  return () => subscriptionExtensions.delete(name)
}
export const projection = 'id,organization_id AS "organizationId",mode,family,revision,data'
export async function readSubscription(scope: Scope, tx?: PoolClient) {
  return (
    await rows<Subscription>(
      `SELECT ${projection} FROM products.subscription WHERE organization_id=$1 AND mode=$2 AND family=$3`,
      [scope.organizationId, scope.mode, scope.family],
      tx
    )
  )[0]
}
export async function organizationRights(scope: Scope) {
  const record = await readSubscription(scope)
  return record ? effectiveRights(record.data) : []
}
export async function changeSubscription(
  scope: Scope,
  by: Actor,
  reason: string,
  change: (current: Subscription | undefined, tx: PoolClient, id: string) => Promise<Agreement | null>,
  choices: Record<string, string> = {},
  validate = true,
  beforeSave?: (data: Agreement, id: string, current?: Subscription) => Promise<void>,
  initialId?: string
) {
  return transaction(async (tx) => {
    const { organizationId, mode, family } = scope
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      JSON.stringify([organizationId, mode, family])
    ])
    const current = await readSubscription(scope, tx)
    const id = current?.id ?? initialId ?? randomUUID()
    const after = await change(structuredClone(current), tx, id)
    if (!after || isDeepStrictEqual(JSON.parse(JSON.stringify(after)), current?.data)) return current
    if (after.terms.family !== family || !reason.trim()) conflict()
    const targets: string[] = []
    for (const [name, ext] of subscriptionExtensions) {
      if (validate) await ext.validate?.(scope, current?.data ?? null, after, choices)
      if (ext.changed) targets.push(name)
    }
    await beforeSave?.(after, id, current)
    const revision = (current?.revision ?? 0) + 1
    await tx.query(
      `INSERT INTO products.subscription(id,organization_id,mode,family,revision,data) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(id) DO UPDATE SET revision=$5,data=$6,updated_at=now()`,
      [id, organizationId, mode, family, revision, after]
    )
    await tx.query(
      'INSERT INTO products.subscription_event(id,subscription_id,revision,actor,reason,previous,current_state,pending) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [randomUUID(), id, revision, by, reason, current?.data, after, targets]
    )
    return { organizationId, mode, family, id, revision, data: after }
  })
}
export async function deliverSubscriptionEvents() {
  const pending = await rows<{ id: string; pending: string[] }>(
    `SELECT id,pending FROM products.subscription_event WHERE cardinality(pending)>0 ORDER BY created_at LIMIT 100`
  )
  for (const item of pending)
    for (const name of item.pending) {
      const deliver = subscriptionExtensions.get(name)?.changed
      if (!deliver) continue
      try {
        await transaction(async (tx) => {
          const [event] = await rows<Scope & { previous: Agreement | null; current_state: Agreement }>(
            `SELECT s.organization_id AS "organizationId",s.mode,s.family,e.previous,e.current_state FROM products.subscription_event e JOIN products.subscription s ON e.subscription_id=s.id WHERE e.id=$1 AND $2=ANY(e.pending) AND NOT EXISTS(SELECT 1 FROM products.subscription_event prior WHERE prior.subscription_id=s.id AND prior.revision<e.revision AND $2=ANY(prior.pending)) FOR UPDATE OF e SKIP LOCKED`,
            [item.id, name],
            tx
          )
          if (!event) return
          const { previous, current_state, ...scope } = event
          await deliver({ id: item.id, scope, previous, current: current_state })
          await tx.query('UPDATE products.subscription_event SET pending=array_remove(pending,$2) WHERE id=$1', [
            item.id,
            name
          ])
        })
      } catch {
        console.error('Subscription delivery pending', item.id, name)
      }
    }
}
