import { subscriptionUsage } from '../../../../utils/subscription-usage'
import { z } from 'zod'
import { admin, getStore } from '../../../../utils/access'
import { parseInput } from '../../../../utils/validation'
import { rows } from '../../../../utils/database'
import { states } from '../../../../../shared/agreement'
import type { AdminRow } from '../../../../../shared/subscription-admin'

export default defineEventHandler(async (event) => {
  await admin(event)
  const { mode } = await getStore()
  const q = parseInput(
    z.object({
      search: z.string().trim().max(200).default(''),
      status: z.enum([...states, 'all']).default('all'),
      page: z.coerce.number().int().min(1).max(100000).default(1),
      sortBy: z.enum(['updatedAt', 'title']).default('updatedAt'),
      sortDir: z.enum(['desc', 'asc']).default('desc')
    }),
    getQuery(event)
  )
  const from = `FROM products.subscription s JOIN public.organization o ON o.id=s.organization_id WHERE s.mode=$1 AND ($2='all' OR s.data->>'status'=$2) AND concat_ws(' ',o.name,s.family,s.data->'terms'->>'title') ILIKE $3`
  const args = [mode, q.status, '%' + q.search + '%']
  const [count] = await rows<{ total: number }>('SELECT count(*)::int AS total ' + from, args)
  const items = await rows<AdminRow>(
    `SELECT s.id,s.organization_id AS "organizationId",s.mode,s.family,s.revision,s.data #- '{billing,portal}' #- '{billing,customer}' #- '{billing,payer}' AS data,o.name,
 s.billing_error IS NOT NULL AS failed,
 COALESCE((SELECT jsonb_agg(CASE WHEN left(i.id,3)='pi_' AND i.data->>'url' IS NOT NULL THEN jsonb_set(i.data,'{url}',to_jsonb('/admin'||(i.data->>'url'))) ELSE i.data END ORDER BY i.created_at DESC) FROM products.subscription_invoice i WHERE i.subscription_id=s.id),'[]') AS invoices,
 (SELECT jsonb_agg(jsonb_build_object('date',created_at,'reason',reason,'actor',actor,'previous',previous->'terms','current',current_state->'terms','before',previous->>'status','after',current_state->>'status') ORDER BY revision DESC) FROM products.subscription_event WHERE subscription_id=s.id) AS history
 ${from} ORDER BY ${q.sortBy === 'title' ? 'o.name' : 's.updated_at'} ${q.sortDir === 'asc' ? 'ASC' : 'DESC'},s.id LIMIT 20 OFFSET $4`,
    [...args, (q.page - 1) * 20]
  )
  return {
    items: await Promise.all(items.map(async (item) => ({ ...item, usage: await subscriptionUsage(item) }))),
    pagination: { total: count!.total, page: q.page, pageSize: 20, pageCount: Math.ceil(count!.total / 20) }
  }
})
