import { admin } from '@nuxt-customer-portal/products/server/utils/access'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type { FallbackPlan } from '@nuxt-customer-portal/products/shared/subscriptions'

export default defineEventHandler(async (event) => {
  const { organizationId } = await admin(event)
  return rows<FallbackPlan>(
    `SELECT p.id, p.slug, p.data->'subscription'->>'family' AS family,
            COALESCE(NULLIF(p.data->'content'->s.default_locale->>'title',''),p.slug) AS title
       FROM products.product p JOIN products.store s ON s.organization_id=p.store_id
      WHERE p.store_id=$1 AND p.data->>'type'='subscription'
        AND p.data->>'isFree'='true' AND p.data->>'status'='published'
      ORDER BY title,p.slug`,
    [organizationId]
  )
})
