import { admin, getStore } from '../../../../utils/access'
import { offers } from '../../../../utils/subscription-offers'
import { rows } from '../../../../utils/database'
import type { Agreement } from '../../../../../shared/agreement'
import { recurringMetrics } from '../../../../../shared/subscription-admin'

export default defineEventHandler(async (event) => {
  await admin(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const store = await getStore()
  const organizations = await rows<{ label: string; value: string }>(
    `SELECT name AS label,id AS value FROM public.organization WHERE organization_type='CLIENT' ORDER BY name,id`
  )
  const items = await rows<{ data: Agreement }>('SELECT data FROM products.subscription WHERE mode=$1', [store.mode])
  const [events] = await rows<{ converted: number; churn: number }>(
    `SELECT count(*) FILTER(WHERE previous->>'status'='trialing' AND current_state->>'status'='active')::int AS converted,
 count(*) FILTER(WHERE (previous->>'status' IN ('active','past_due') OR (previous->>'status'='suspended' AND previous->>'suspendedFrom' IS DISTINCT FROM 'free' AND previous->>'suspendedFrom' IS DISTINCT FROM 'trialing')) AND current_state->>'status' IN ('cancelled','expired','free'))::int AS churn FROM products.subscription_event e JOIN products.subscription s ON e.subscription_id=s.id WHERE mode=$1 AND e.created_at>=now()-interval '30 days'`,
    [store.mode]
  )
  return {
    mode: store.mode,
    organizations,
    plans: await offers(store, getQuery(event).locale === 'nl' ? 'nl' : 'en'),
    metrics: {
      ...recurringMetrics(
        items.map((i) => i.data),
        Date.now()
      ),
      ...events!
    }
  }
})
