import { marketingAdmin } from '../../../utils/access'
import { emailTemplateContent } from '../../../utils/email-layouts'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { letterTemplateSchema } from '../../../../shared/letter-design'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  return emailTemplateContent(organizationId, parseInput(letterTemplateSchema, getQuery(event).kind))
})
