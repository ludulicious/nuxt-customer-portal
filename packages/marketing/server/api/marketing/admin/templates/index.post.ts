import { marketingAdmin } from '../../../../utils/access'
import { saveEmailTemplate } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingTemplateSchema } from '../../../../../shared/email-templates'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  return saveEmailTemplate(organizationId, parseInput(marketingTemplateSchema, await readBody(event)))
})
