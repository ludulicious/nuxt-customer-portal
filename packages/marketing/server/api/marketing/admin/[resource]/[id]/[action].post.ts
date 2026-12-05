import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { inviteContactToTopic } from '../../../../../utils/topic-invitations'
import { senderRow } from '../../../../../utils/sender'
import { liveMarketingEnabled, marketingAdmin } from '../../../../../utils/access'
import { contactActor } from '../../../../../utils/contact-access'
import { z } from 'zod'
import { archiveWorkflow, setWorkflowDownloadSection } from '../../../../../utils/workflow-lifecycle'
import {
  changeContactSegments,
  editContact,
  enrollManually,
  setMembership,
  setWorkflowPaused
} from '../../../../../utils/repository'
import {
  contactSegmentsSchema,
  editContactSchema,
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
  const actor = await contactActor(session.user)
  switch (`${getRouterParam(event, 'resource')}/${getRouterParam(event, 'action')}`) {
    case 'segments/membership': {
      const { contactId, add } = parseInput(membershipSchema, body)
      return setMembership(organizationId, id, contactId, add, actor.email)
    }
    case 'contacts/segments':
      return changeContactSegments(organizationId, id, parseInput(contactSegmentsSchema, body), actor.email)
    case 'contacts/edit':
      return editContact(organizationId, id, parseInput(editContactSchema, body), actor)
    case 'contacts/invite': {
      const { purposeId } = parseInput(topicInvitationSchema, body)
      if (!(await liveMarketingEnabled()) || !(await senderRow(organizationId))) {
        throw createError({
          statusCode: 409,
          message: 'Configure a live marketing sender before sending invitations',
          data: { code: 'INVITE_SENDER' }
        })
      }
      return inviteContactToTopic(organizationId, id, purposeId, actor.id, actor.email)
    }
    case 'workflows/enroll':
      return enrollManually(organizationId, id, parseInput(enrollmentSchema, body).contactId, actor.email)
    case 'workflows/pause':
      return setWorkflowPaused(organizationId, id, parseInput(workflowPauseSchema, body).paused)
    case 'workflows/archive':
      return archiveWorkflow(organizationId, id)
    case 'workflows/section':
      return setWorkflowDownloadSection(
        organizationId,
        id,
        parseInput(z.object({ inDownloadSection: z.boolean() }), body).inDownloadSection
      )
    default:
      throw createError({ statusCode: 404 })
  }
})
