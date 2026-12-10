import { marketingAdmin } from '../../../../../utils/access'
import { restoreEmailTemplate } from '../../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = parseInput(idSchema, rawId)
  return restoreEmailTemplate(organizationId, id)
})
