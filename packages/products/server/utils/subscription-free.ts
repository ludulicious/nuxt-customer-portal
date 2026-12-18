import type { PoolClient } from 'pg'
import type { Agreement, Scope } from '../../shared/agreement'
import { lifecycle, freeAgreement, applyBoundary } from '../../shared/agreement'
import { changeSubscription, fallbackOffer, projection, system } from './subscriptions'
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
  const fallback = data.terms.fallbackTerms ?? (data.terms.fallback ? await fallbackOffer(data.terms, store, tx) : null)
  if (!result.scheduled) {
    return fallback ? freeAgreement(data, fallback, now) : result
  }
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
