import { manager } from '../../../utils/subscriptions'
import { getStore } from '../../../utils/access'
import { rows } from '../../../utils/database'
import type { BillingInvoice } from '../../../../shared/subscription-billing'

export default defineEventHandler(async (event) => {
  const { organizationId } = await manager(event)
  const { mode } = await getStore()
  setHeader(event, 'Cache-Control', 'private, no-store')
  const invoices = await rows<{ data: BillingInvoice }>(
    `SELECT i.data FROM products.subscription_invoice i JOIN products.subscription s ON s.id=i.subscription_id WHERE left(i.id,3)<>'pi_' AND s.organization_id=$1 AND s.mode=$2 ORDER BY i.created_at DESC`,
    [organizationId, mode]
  )
  return { organizationId, invoices: invoices.map((i) => i.data) }
})
