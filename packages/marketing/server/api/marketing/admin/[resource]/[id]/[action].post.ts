import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../../../utils/access'
import { enrollManually, setMembership, setWorkflowPaused } from '../../../../../utils/repository'
import { enrollmentSchema, idSchema, membershipSchema, workflowPauseSchema } from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = await readBody(event)
  switch (`${getRouterParam(event, 'resource')}/${getRouterParam(event, 'action')}`) {
    case 'segments/membership': {
      const { contactId, add } = parseInput(membershipSchema, body)
      return setMembership(organizationId, id, contactId, add)
    }
    case 'workflows/enroll':
      return enrollManually(organizationId, id, parseInput(enrollmentSchema, body).contactId)
    case 'workflows/pause':
      return setWorkflowPaused(organizationId, id, parseInput(workflowPauseSchema, body).paused)
    default:
      throw createError({ statusCode: 404 })
  }
})
