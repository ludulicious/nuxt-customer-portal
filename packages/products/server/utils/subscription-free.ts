import type { PoolClient } from 'pg'
import type { Agreement, Scope, Terms } from '../../shared/agreement'
import { lifecycle, freeAgreement, applyBoundary } from '../../shared/agreement'
import { getProduct } from './catalog'
import { changeSubscription, conflict, productTerms, projection, system } from './subscriptions'
import { rows } from './database'
import type { Store } from './access'

export async function cancellation(
  data: Agreement,
  store: Store,
  tx: PoolClient,
  choices: Record<string, string>,
  now = Date.now()
) {
  const result = lifecycle(data, 'cancel', now)
  let fallback: Terms | null = null
  if (data.terms.fallback) {
    const product = await getProduct(store.organization_id, data.terms.fallback, true, tx)
    const [target] = productTerms(product, { ...store, enabled: true }, store.default_locale)
    if (!target || target.family !== data.terms.family || target.interval !== 'free') conflict('Invalid fallback')
    fallback = target
  }
  if (!result.scheduled) return fallback ? freeAgreement(data, fallback, now) : result
  result.scheduled = { ...result.scheduled, terms: fallback, choices }
  return result
}
export async function processBoundaries() {
  const due = await rows<Scope>(
    `SELECT ${projection} FROM products.subscription WHERE data->'billing' IS NULL AND
 (data->'scheduled'->>'at'<=$1 OR (data->>'status' IN ('active','trialing') AND data->>'end'<=$1)
 OR (data->>'status'='past_due' AND data->>'graceEnd'<=$1)) ORDER BY updated_at LIMIT 100`,
    [new Date().toISOString()]
  )
  for (const { organizationId, mode, family } of due) {
    await changeSubscription(
      { organizationId, mode, family },
      system,
      'Period boundary',
      async (current) => (current ? applyBoundary(current.data, Date.now()) : null),
      {},
      false
    )
  }
}
