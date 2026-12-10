import { marketingAdmin } from '../../../../utils/access'
import { saveVisualStyle } from '../../../../utils/visual-styles'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { visualStyleSchema } from '../../../../../shared/visual-styles'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  return saveVisualStyle(organizationId, parseInput(visualStyleSchema, await readBody(event)))
})
