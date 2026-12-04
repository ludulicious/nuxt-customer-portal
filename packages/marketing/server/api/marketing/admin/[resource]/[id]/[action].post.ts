import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { inviteContactToTopic } from '../../../../../utils/topic-invitations'
import { senderRow } from '../../../../../utils/sender'
import { liveMarketingEnabled, marketingAdmin } from '../../../../../utils/access'
import {
  changeContactSegments,
  enrollManually,
  setMembership,
  setWorkflowPaused
} from '../../../../../utils/repository'
import {
  contactSegmentsSchema,
  enrollmentSchema,
  idSchema,
  membershipSchema,
  topicInvitationSchema,
  workflowPauseSchema
} from '../../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId, session } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = await readBody(event)
  switch (`${getRouterParam(event, 'resource')}/${getRouterParam(event, 'action')}`) {
    case 'segments/membership': {
      const { contactId, add } = parseInput(membershipSchema, body)
      return setMembership(organizationId, id, contactId, add)
    }
    case 'contacts/segments':
      return changeContactSegments(organizationId, id, parseInput(contactSegmentsSchema, body))
    case 'contacts/invite': {
      const { purposeId } = parseInput(topicInvitationSchema, body)
      if (!(await liveMarketingEnabled()) || !(await senderRow(organizationId))) {
        throw createError({
          statusCode: 409,
          message: 'Configure a live marketing sender before sending invitations',
          data: { code: 'INVITE_SENDER' }
        })
      }
      return inviteContactToTopic(organizationId, id, purposeId, session.user.id)
    }
    case 'workflows/enroll':
      return enrollManually(organizationId, id, parseInput(enrollmentSchema, body).contactId)
    case 'workflows/pause':
      return setWorkflowPaused(organizationId, id, parseInput(workflowPauseSchema, body).paused)
    default:
      throw createError({ statusCode: 404 })
  }
})
