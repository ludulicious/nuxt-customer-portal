import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../../shared/validation'
import { getContactActivity } from '../../../../../utils/contact-activity'
import { marketingAdmin } from '../../../../../utils/access'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  if (getRouterParam(event, 'resource') !== 'contacts' || getRouterParam(event, 'action') !== 'activity') {
    throw createError({ statusCode: 404 })
  }
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return getContactActivity(organizationId, parseInput(idSchema, getRouterParam(event, 'id')))
})
