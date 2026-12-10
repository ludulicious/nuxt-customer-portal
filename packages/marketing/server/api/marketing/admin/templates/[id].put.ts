import { marketingAdmin } from '../../../../utils/access'
import { saveEmailTemplate } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'
import { templateStarterRole } from '../../../../../shared/letter-design'
import { marketingTemplateSchema } from '../../../../../shared/email-templates'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = templateStarterRole(rawId) ? rawId : parseInput(idSchema, rawId)
  return saveEmailTemplate(organizationId, parseInput(marketingTemplateSchema, await readBody(event)), id)
})
