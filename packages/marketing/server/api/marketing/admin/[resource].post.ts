import { savePurpose } from '../../../utils/purposes'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin, liveMarketingEnabled } from '../../../utils/access'
import {
  previewBroadcast,
  queueBroadcast,
  saveMarketingEmail,
  saveSegment,
  saveWorkflow
} from '../../../utils/repository'
import { renderMarketingEmail } from '../../../utils/email-content'
import { senderRow } from '../../../utils/sender'
import {
  broadcastSchema,
  marketingEmailPreviewSchema,
  marketingEmailSchema,
  purposeSchema,
  namedSchema,
  sendBroadcastSchema,
  workflowSchema
} from '../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const body = await readBody(event)
  switch (getRouterParam(event, 'resource')) {
    case 'purposes':
      return savePurpose(organizationId, parseInput(purposeSchema, body))
    case 'emails':
      return saveMarketingEmail(organizationId, parseInput(marketingEmailSchema, body))
    case 'email-preview':
      return renderMarketingEmail(parseInput(marketingEmailPreviewSchema, body), 'markdown')
    case 'segments':
      return saveSegment(organizationId, parseInput(namedSchema, body).name)
    case 'workflows':
      return saveWorkflow(organizationId, parseInput(workflowSchema, body))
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
