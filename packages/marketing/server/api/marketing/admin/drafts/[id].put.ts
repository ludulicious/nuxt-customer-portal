import { marketingAdmin } from '../../../../utils/access'
import { saveMailingDraft } from '../../../../utils/mailing-drafts'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'
import { draftSaveSchema } from '../../../../../shared/workspace'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = parseInput(draftSaveSchema, await readBody(event))
  return saveMailingDraft(organizationId, id, body.content, body.revision)
})
