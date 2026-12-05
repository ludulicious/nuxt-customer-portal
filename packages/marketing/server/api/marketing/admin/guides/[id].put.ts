import { marketingAdmin } from '../../../../utils/access'
import { saveGuide } from '../../../../utils/guides'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../shared/validation'
import { guideUpdateSchema } from '../../../../../shared/workspace'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = parseInput(guideUpdateSchema, await readBody(event))
  return saveGuide(organizationId, body, id, body.revision)
})
