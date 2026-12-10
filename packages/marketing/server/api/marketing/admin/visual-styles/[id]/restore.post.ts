import { marketingAdmin } from '../../../../../utils/access'
import { restoreVisualStyle } from '../../../../../utils/visual-styles'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = parseInput(idSchema, rawId)
  return restoreVisualStyle(organizationId, id)
})
