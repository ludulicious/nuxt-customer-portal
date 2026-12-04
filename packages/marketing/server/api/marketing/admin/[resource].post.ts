import { previewAppointmentSchedule, previewScheduledEmail } from '../../../utils/appointment-schedule-preview'
import {
  appointmentSchedulePreviewSchema,
  scheduleEmailPreviewSchema
} from '../../../../shared/appointment-schedule-preview'
import { savePurpose } from '../../../utils/purposes'
import { saveSignupForm } from '../../../utils/signup-forms'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin, liveMarketingEnabled } from '../../../utils/access'
import {
  previewBroadcast,
  queueBroadcast,
  saveMarketingEmail,
  saveSegment,
  saveWorkflow,
  saveWorkflowDraft
} from '../../../utils/repository'
import { previewAppointmentWorkflowEmail } from '../../../utils/appointment-workflow-email'
import { previewMarketingEmail } from '../../../utils/email-content'
import { renderTopicInvitationEmail } from '../../../utils/topic-invitation-email'
import { topicInvitationEmailExamples } from '../../../../shared/email-placeholders'
import { senderRow } from '../../../utils/sender'
import {
  broadcastSchema,
  marketingEmailPreviewSchema,
  marketingEmailSchema,
  purposeSchema,
  namedSchema,
  sendBroadcastSchema,
  signupFormSchema,
  workflowSaveSchema,
  workflowDraftSchema
} from '../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const body = await readBody(event)
  switch (getRouterParam(event, 'resource')) {
    case 'signup-forms':
      return saveSignupForm(organizationId, parseInput(signupFormSchema, body))
    case 'purposes':
      return savePurpose(organizationId, parseInput(purposeSchema, body))
    case 'emails':
      return saveMarketingEmail(organizationId, parseInput(marketingEmailSchema, body))
    case 'email-preview': {
      const { kind, locale, ...copy } = parseInput(marketingEmailPreviewSchema, body)
      if (kind === 'appointment') {
        return previewAppointmentWorkflowEmail(copy, locale)
      }
      if (kind === 'topic-invitation') {
        return renderTopicInvitationEmail(
          locale,
          {
            ...topicInvitationEmailExamples,
            topic_label: locale === 'nl' ? 'Nieuwsbrief' : topicInvitationEmailExamples.topic_label
          },
          '100 Example Street',
          'https://example.test/preferences',
          copy
        )
      }
      return previewMarketingEmail(copy, locale, 'markdown')
    }
    case 'appointment-schedule-preview':
      return previewAppointmentSchedule(parseInput(appointmentSchedulePreviewSchema, body))
    case 'appointment-schedule-email-preview':
      return previewScheduledEmail(organizationId, parseInput(scheduleEmailPreviewSchema, body))
    case 'segments':
      return saveSegment(organizationId, parseInput(namedSchema, body).name)
    case 'workflows':
      return body?.draft === true
        ? saveWorkflowDraft(organizationId, parseInput(workflowDraftSchema, body))
        : saveWorkflow(organizationId, parseInput(workflowSaveSchema, body))
    case 'preview':
      return previewBroadcast(organizationId, parseInput(broadcastSchema, body))
    case 'broadcasts': {
      if (!(await liveMarketingEnabled()) || !(await senderRow(organizationId))) {
        throw createError({ statusCode: 409, message: 'Configure a live marketing sender before sending' })
      }
      return queueBroadcast(organizationId, parseInput(sendBroadcastSchema, body))
    }
    default:
      throw createError({ statusCode: 404 })
  }
})
