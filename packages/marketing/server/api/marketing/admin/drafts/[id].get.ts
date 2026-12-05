import { marketingAdmin } from '../../../../utils/access'
import { mailingDraft } from '../../../../utils/mailing-drafts'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  return mailingDraft(organizationId, id)
})
