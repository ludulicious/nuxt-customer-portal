import { z } from 'zod'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../utils/access'
import type { BookingProgress } from '../../../../shared/workspace'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const { workflowId, page } = parseInput(
    z.object({ workflowId: z.uuid(), page: z.coerce.number().int().min(1).default(1) }),
    getQuery(event)
  )
  return rows<BookingProgress>(
    `SELECT r.id,r.email,a.start_at AS "startAt",a.status,COALESCE(NULLIF(a.snapshot->>'timezone',''),'Europe/Amsterdam') AS timezone,
 (SELECT jsonb_agg(jsonb_build_object('name',COALESCE(NULLIF(v.steps->d.step->'copy'->(CASE WHEN o.snapshot->>'locale'='nl' THEN 'nl' ELSE 'en' END)->>'subject',''),v.steps->d.step->>'emailName'), 'status',CASE WHEN w.archived_at IS NOT NULL AND d.status='queued' THEN 'skipped' ELSE d.status END,'reason',d.error,'step',d.step+1) ORDER BY d.step) FROM marketing.appointment_delivery d WHERE d.run_id=r.id) AS steps
 FROM marketing.appointment_run r JOIN marketing.workflow w ON w.id=r.workflow_id JOIN marketing.workflow_version v ON v.workflow_id=r.workflow_id AND v.revision=r.revision JOIN planning.appointment a ON a.id=r.appointment_id AND a.store_id=r.store_id JOIN products.orders o ON o.id=a.order_id AND o.store_id=r.store_id
 WHERE r.store_id=$1 AND r.workflow_id=$2 ORDER BY a.start_at DESC,r.id LIMIT 11 OFFSET $3`,
    [organizationId, workflowId, (page - 1) * 10]
  )
})
