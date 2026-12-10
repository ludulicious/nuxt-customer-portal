import { z } from 'zod'
import { marketingAdmin } from '../../../../utils/access'
import { listEmailTemplates } from '../../../../utils/email-templates'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { emailKindSchema } from '../../../../../shared/validation'

const statusSchema = z.enum(['active', 'archived'])

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const query = getQuery(event)
  const kind = query.kind ? parseInput(emailKindSchema, query.kind) : undefined
  const status = query.status ? parseInput(statusSchema, query.status) : 'active'
  return listEmailTemplates(organizationId, kind, status)
})
