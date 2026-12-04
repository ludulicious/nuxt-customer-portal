import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema } from '../../../../../../shared/validation'
import { getContactActivity } from '../../../../../utils/contact-activity'
import { marketingAdmin } from '../../../../../utils/access'
import { workflowDeletion } from '../../../../../utils/workflow-lifecycle'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  switch (`${getRouterParam(event, 'resource')}/${getRouterParam(event, 'action')}`) {
    case 'contacts/activity':
      return getContactActivity(organizationId, id)
    case 'workflows/deletion':
      return workflowDeletion(organizationId, id)
    default:
      throw createError({ statusCode: 404 })
  }
})
