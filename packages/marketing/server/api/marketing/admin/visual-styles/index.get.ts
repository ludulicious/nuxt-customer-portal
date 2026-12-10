import { z } from 'zod'
import { marketingAdmin } from '../../../../utils/access'
import { listVisualStyles } from '../../../../utils/visual-styles'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'

const statusSchema = z.enum(['active', 'archived'])

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const query = getQuery(event)
  const status = query.status ? parseInput(statusSchema, query.status) : 'active'
  return listVisualStyles(organizationId, status)
})
