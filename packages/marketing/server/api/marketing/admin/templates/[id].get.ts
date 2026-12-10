import { marketingAdmin } from '../../../../utils/access'
import { getEmailTemplate } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'
import { templateStarterRole } from '../../../../../shared/letter-design'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = templateStarterRole(rawId) ? rawId : parseInput(idSchema, rawId)
  return getEmailTemplate(organizationId, id)
})
