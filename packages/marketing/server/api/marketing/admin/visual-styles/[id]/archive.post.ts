import { marketingAdmin } from '../../../../../utils/access'
import { archiveVisualStyle } from '../../../../../utils/visual-styles'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { visualStyleBuiltInRole } from '../../../../../../shared/visual-styles'
import { idSchema } from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = visualStyleBuiltInRole(rawId) ? rawId : parseInput(idSchema, rawId)
  return archiveVisualStyle(organizationId, id)
})
