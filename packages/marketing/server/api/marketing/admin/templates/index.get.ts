import { marketingAdmin } from '../../../../utils/access'
import { listEmailTemplates } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { emailKindSchema } from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawKind = getQuery(event).kind
  const kind = rawKind ? parseInput(emailKindSchema, rawKind) : undefined
  return listEmailTemplates(organizationId, kind)
})
