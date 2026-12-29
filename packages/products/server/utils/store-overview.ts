import type { Agreement } from '../../shared/agreement'
import { recurringMetrics } from '../../shared/subscription-admin'
import type { StoreOverview, OrderMetrics } from '../../shared/store-overview'
import type { Store } from './access'
import { rows } from './database'

export async function subscriptionMetrics(mode: Store['mode']) {
  const items = await rows<{ data: Agreement }>('SELECT data FROM products.subscription WHERE mode=$1', [mode])
  const [events] = await rows<{ converted: number; churn: number }>(
    `SELECT count(*) FILTER(WHERE previous->>'status'='trialing' AND current_state->>'status'='active')::int AS converted,
 count(*) FILTER(WHERE (previous->>'status' IN ('active','past_due') OR (previous->>'status'='suspended' AND previous->>'suspendedFrom' IS DISTINCT FROM 'free' AND previous->>'suspendedFrom' IS DISTINCT FROM 'trialing')) AND current_state->>'status' IN ('cancelled','expired','free'))::int AS churn FROM products.subscription_event e JOIN products.subscription s ON e.subscription_id=s.id WHERE mode=$1 AND e.created_at>=now()-interval '30 days'`,
    [mode]
  )
  return {
    ...recurringMetrics(
      items.map((i) => i.data),
      Date.now()
    ),
    ...events!
  }
}

async function orderMetrics(store: Pick<Store, 'organization_id' | 'mode'>): Promise<OrderMetrics> {
  // One checkout has one currency. Use its first price snapshot, never today's catalogue price.
  const groups = await rows<{
    currency: string | null
    paid: number
    accepted: number
    pending: number
    failed: number
    expired: number
    recent: number
    amount: string
    refunded: string
  }>(
    `
    WITH orders AS (
      SELECT o.status,o.created_at,o.total,o.refunded,
        (SELECT l.snapshot#>>'{price,currency}' FROM products.order_line l WHERE l.order_id=o.id ORDER BY l.position LIMIT 1) AS currency
      FROM products.orders o
      WHERE o.store_id=$1 AND o.snapshot->>'storeMode'=$2
    )
    SELECT currency,
      count(*) FILTER(WHERE status='paid')::int AS paid,
      count(*) FILTER(WHERE status='accepted')::int AS accepted,
      count(*) FILTER(WHERE status='pending')::int AS pending,
      count(*) FILTER(WHERE status='failed')::int AS failed,
      count(*) FILTER(WHERE status='expired')::int AS expired,
      count(*) FILTER(WHERE status IN ('paid','accepted') AND created_at>=now()-interval '30 days')::int AS recent,
      coalesce(sum(total) FILTER(WHERE status IN ('paid','accepted')),0) AS amount,
      coalesce(sum(refunded) FILTER(WHERE status IN ('paid','accepted')),0) AS refunded
    FROM orders GROUP BY currency ORDER BY currency`,
    [store.organization_id, store.mode]
  )
  const result: OrderMetrics = { paid: 0, accepted: 0, pending: 0, failed: 0, expired: 0, recent: 0, amounts: [] }
  for (const group of groups) {
    for (const key of ['paid', 'accepted', 'pending', 'failed', 'expired', 'recent'] as const) {
      result[key] += group[key]
    }
    const count = group.paid + group.accepted
    if (count && group.currency) {
      const refunded = Number(group.refunded)
      result.amounts.push({ currency: group.currency, amount: Number(group.amount) - refunded, refunded, count })
    }
  }
  return result
}

export async function storeOverview(store: Pick<Store, 'organization_id' | 'mode'>): Promise<StoreOverview> {
  const types = await rows<{ kind: string }>(
    `
    SELECT DISTINCT data->>'type' AS kind FROM products.product
    WHERE store_id=$1 AND data->>'status'='published'`,
    [store.organization_id]
  )
  const [orders, subscriptions] = await Promise.all([
    types.some((p) => p.kind === 'service' || p.kind === 'digital') ? orderMetrics(store) : null,
    types.some((p) => p.kind === 'subscription') ? subscriptionMetrics(store.mode) : null
  ])
  return { mode: store.mode, orders, subscriptions }
}
