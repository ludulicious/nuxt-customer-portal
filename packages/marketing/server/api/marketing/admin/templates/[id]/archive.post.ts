import { marketingAdmin } from '../../../../../utils/access'
import { archiveEmailTemplate } from '../../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { templateStarterRole } from '../../../../../../shared/letter-design'
import { idSchema } from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = templateStarterRole(rawId) ? rawId : parseInput(idSchema, rawId)
  return archiveEmailTemplate(organizationId, id)
})
