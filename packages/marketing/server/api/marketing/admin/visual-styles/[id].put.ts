import { marketingAdmin } from '../../../../utils/access'
import { saveVisualStyle } from '../../../../utils/visual-styles'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { visualStyleBuiltInRole, visualStyleSchema } from '../../../../../shared/visual-styles'
import { idSchema } from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const rawId = decodeURIComponent(getRouterParam(event, 'id') || '')
  const id = visualStyleBuiltInRole(rawId) ? rawId : parseInput(idSchema, rawId)
  return saveVisualStyle(organizationId, parseInput(visualStyleSchema, await readBody(event)), id)
})
