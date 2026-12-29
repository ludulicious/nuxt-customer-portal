import type { z } from 'zod'
import type { Terms, Scope } from '../../shared/agreement'
import type { BillingInvoice } from '../../shared/subscription-billing'
import {
  projectedDates,
  type Renewal,
  type RenewalPage,
  type RenewalActivity,
  type renewalFilters
} from '../../shared/subscription-renewals'
import { periodEnd } from '../../shared/subscription-period'
import { rows } from './database'
import { totals } from './subscription-payments'

type Filter = z.infer<typeof renewalFilters> & { subscription?: string; page: number }
interface Snapshot {
  id: string
  name: string
  due: string
  terms: Terms
  rate: number
  anchor: number | null
  status: string
  processing: boolean
  next: string | null
  deadline: string | null
  receipt: BillingInvoice | null
  current: boolean
  end: string | null
}

// Each period is keyed by its original due date, even after retries or a switch to Free.
// Only the final revision of a closed period is needed here. Read the timeline for
// the visible page separately so that the list never includes raw account data.
const snapshots = `
WITH scope AS (
 SELECT s.id,o.name,s.data FROM products.subscription s JOIN public.organization o ON o.id=s.organization_id
 WHERE s.mode=$1 AND ($2::text IS NULL OR s.id=$2) AND strpos(lower(o.name),lower($3))>0
), cycles AS (
 SELECT id,name,data AS before,data AS after,NULL::jsonb AS receipt,true AS current,0 AS revision
 FROM scope WHERE data->>'status' IN ('active','trialing','past_due')
 UNION ALL
 SELECT s.id,s.name,e.previous,e.current_state,e.receipt,false,e.revision
 FROM scope s JOIN products.subscription_event e ON e.subscription_id=s.id
 WHERE (
   (e.receipt IS NOT NULL AND (e.previous#>>'{billing,portal,intent}' IS NOT NULL
       OR e.previous#>>'{billing,portal,action,kind}'='recover'
       OR (e.previous->>'status' IN ('active','trialing','past_due') AND e.previous->>'end'=e.current_state->>'start'
           AND e.previous#>>'{billing,portal,action,kind}' IS DISTINCT FROM 'upgrade')))
   OR (e.current_state->>'status' IN ('free','suspended','cancelled') AND
       (e.previous->>'status'='past_due' OR e.current_state->>'paymentFallbackAt' IS NOT NULL
        OR (e.previous#>>'{billing,portal,intent}' IS NOT NULL AND e.current_state->>'graceEnd' IS NOT NULL)))
 )
 AND ($4::text IS NULL OR e.previous->>'end'>=$4)
 AND ($5::text IS NULL OR left(e.previous->>'end',10)<=$5)
), charges AS (
 SELECT DISTINCT ON (id,before->>'end') id,name,before->>'end' AS due,before#>'{billing,portal}' AS profile,after,receipt,current,
 coalesce(after->>'graceEnd',before->>'graceEnd',after->>'paymentFallbackAt') AS deadline,
 CASE WHEN before->'scheduled' IS NOT NULL THEN before#>'{scheduled,terms}'
      WHEN before->>'status' IN ('trialing','past_due') OR before#>>'{terms,renew}'='true' THEN before->'terms' END AS plan
 FROM cycles WHERE before->>'end' IS NOT NULL AND before#>'{billing,portal}' IS NOT NULL
 ORDER BY id,before->>'end',current DESC,revision DESC
)
SELECT id,name,due,plan - 'fallbackTerms' - 'rightLabels' AS terms,(profile->>'rate')::int AS rate,
 (profile->>'anchor')::int AS anchor, after->>'status' AS status,
 (profile->>'intent' IS NOT NULL OR coalesce(profile#>>'{action,kind}'='recover',false)) AS processing,
 profile#>>'{recovery,nextAttempt}' AS next,deadline,after->>'end' AS "end",receipt,current
FROM charges WHERE plan->>'interval' IN ('month','year') AND strpos(lower(plan->>'title'),lower($6))>0`

function toRenewals(row: Snapshot, now: number): Renewal[] {
  const { terms, receipt } = row
  const base = {
    subscription: row.id,
    customer: row.name,
    product: terms.title,
    currency: receipt?.currency ?? terms.currency,
    due: row.due,
    amount: receipt?.total ?? totals(terms, { rate: row.rate }).total,
    activity: []
  }
  if (receipt) {
    const status = receipt.refunded >= receipt.total ? 'refunded' : receipt.refunded ? 'partial' : 'paid'
    return [
      {
        ...base,
        status,
        deadline: row.deadline ?? undefined,
        periodEnd: row.end ?? undefined,
        invoice: receipt.url ? { id: receipt.id, number: receipt.number } : undefined
      }
    ]
  }
  if (!row.current) {
    const status = row.status === 'free' ? 'free' : row.status === 'suspended' ? 'suspended' : 'cancelled'
    return [{ ...base, status, deadline: row.deadline ?? undefined }]
  }
  if (row.status === 'past_due') {
    return [
      {
        ...base,
        status: row.processing ? 'processing' : 'past_due',
        deadline: row.deadline ?? undefined,
        nextAttempt: !row.processing && row.next ? row.next : undefined
      }
    ]
  }
  if (row.processing || Date.parse(row.due) <= now) {
    return [{ ...base, status: 'processing' }]
  }
  return projectedDates(row.due, terms.interval, row.anchor, terms.renew).map((due) => ({
    ...base,
    due,
    periodEnd: periodEnd(due, terms.interval, row.anchor ?? new Date(row.due).getUTCDate()),
    status: 'scheduled'
  }))
}

async function addActivity(items: Renewal[], mode: Scope['mode']) {
  const visible = items.filter((i) => i.status !== 'scheduled')
  if (!visible.length) {
    return
  }
  const actions = await rows<RenewalActivity & { idx: number }>(
    `
    WITH wanted AS (
      SELECT s.id,w.due,w.idx::int FROM unnest($1::text[],$2::text[]) WITH ORDINALITY w(id,due,idx)
      JOIN products.subscription s ON s.id=w.id AND s.mode=$3
    ), activity AS (
      SELECT w.idx,e.created_at AS at,CASE
        WHEN e.receipt IS NOT NULL AND e.previous#>>'{billing,portal,action,kind}' IS DISTINCT FROM 'upgrade' THEN 'paid'
        WHEN e.previous#>>'{billing,portal,intent}' IS NOT NULL AND e.current_state#>>'{billing,portal,intent}' IS NULL THEN 'failed'
        WHEN e.previous#>>'{billing,portal,action,kind}'='recover' AND e.current_state->'billing'->>'setup' IS NULL THEN 'abandoned'
        WHEN e.previous->>'status' IN ('active','trialing') AND e.current_state->>'status'='past_due'
          AND e.previous#>>'{billing,portal,method}' IS NULL THEN 'missing'
      END AS kind
      FROM wanted w JOIN products.subscription_event e ON e.subscription_id=w.id AND e.previous->>'end'=w.due
      UNION ALL
      SELECT w.idx,min(n.created_at),n.renewal_kind
      FROM wanted w JOIN products.subscription_notice n ON n.subscription_id=w.id AND n.renewal_at=w.due::timestamptz
      GROUP BY w.idx,n.renewal_kind,date_trunc('minute',n.created_at)
    ) SELECT idx,at,kind FROM activity WHERE kind IS NOT NULL ORDER BY at`,
    [visible.map((i) => i.subscription), visible.map((i) => i.due), mode]
  )
  for (const { idx, at, kind } of actions) {
    visible[idx - 1]!.activity.push({ at, kind })
  }
}

export async function renewalReport(mode: Scope['mode'], filter: Filter, now = Date.now()): Promise<RenewalPage> {
  const { subscription, customer, product, from, through, page, status } = filter
  const records = await rows<Snapshot>(snapshots, [
    mode,
    subscription ?? null,
    customer,
    from ?? null,
    through ?? null,
    product
  ])
  const group = (r: Renewal) => (['past_due', 'processing'].includes(r.status) ? 0 : r.status === 'scheduled' ? 1 : 2)
  const ordered = records
    .flatMap((record) => toRenewals(record, now))
    .filter((r) => {
      const day = r.due.slice(0, 10)
      return (status === 'all' || r.status === status) && (!from || day >= from) && (!through || day <= through)
    })
    .sort(
      (a, b) =>
        group(a) - group(b) ||
        (group(a) === 1 ? 1 : -1) * a.due.localeCompare(b.due) ||
        a.subscription.localeCompare(b.subscription)
    )
  const pageSize = 20
  const items = ordered.slice((page - 1) * pageSize, page * pageSize)
  await addActivity(items, mode)
  return { items, total: ordered.length, pageSize }
}
