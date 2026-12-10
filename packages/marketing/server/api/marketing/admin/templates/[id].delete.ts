import { marketingAdmin } from '../../../../utils/access'
import { deleteEmailTemplate } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, decodeURIComponent(getRouterParam(event, 'id') || ''))
  return deleteEmailTemplate(organizationId, id)
})
