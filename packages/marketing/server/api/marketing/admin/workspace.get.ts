import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { marketingAdmin } from '../../../utils/access'
import { listBroadcasts } from '../../../utils/repository'
import type { MailingDraft } from '../../../../shared/workspace'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const [drafts, broadcasts, sequences, failures] = await Promise.all([
    rows<MailingDraft>(
      'SELECT id,content,revision,updated_at AS "updatedAt" FROM marketing.mailing_draft WHERE store_id=$1 ORDER BY updated_at DESC,id LIMIT 1',
      [organizationId]
    ),
    listBroadcasts(organizationId, { search: '', page: 1 }),
    rows<{ id: string; name: string; kind: string; count: number }>(
      `SELECT id,name,kind,count FROM (
 SELECT f.id,f.name,'guide' AS kind,(SELECT count(*)::int FROM marketing.delivery d WHERE d.guide_form_id=f.id) AS count FROM marketing.signup_form f WHERE f.store_id=$1 AND f.guide IS NOT NULL AND f.published
 UNION ALL SELECT w.id,w.name,w.kind,CASE WHEN w.kind='appointment' THEN (SELECT count(*)::int FROM marketing.appointment_run r WHERE r.workflow_id=w.id) ELSE (SELECT count(*)::int FROM marketing.enrollment e WHERE e.workflow_id=w.id) END
 FROM marketing.workflow w WHERE w.store_id=$1 AND w.revision>0 AND NOT w.paused AND w.archived_at IS NULL) active ORDER BY kind='guide' DESC,lower(name),id LIMIT 5`,
      [organizationId]
    ),
    rows<{ count: number }>(
      `SELECT (SELECT count(*) FROM marketing.delivery WHERE store_id=$1 AND status IN ('failed','bounced','complained'))::int+(SELECT count(*) FROM marketing.appointment_delivery d JOIN marketing.appointment_run r ON r.id=d.run_id WHERE r.store_id=$1 AND d.status='failed')::int AS count`,
      [organizationId]
    )
  ])
  return {
    draft: drafts[0] ?? null,
    broadcasts: broadcasts.items.slice(0, 4),
    sequences,
    failures: failures[0]?.count ?? 0
  }
})
