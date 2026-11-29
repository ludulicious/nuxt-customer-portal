import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin, liveMarketingEnabled } from '../../../utils/access'
import { marketingRecipients, queueBroadcast, saveSegment, saveWorkflow } from '../../../utils/repository'
import { senderRow } from '../../../utils/sender'
import { broadcastSchema, namedSchema, sendBroadcastSchema, workflowSchema } from '../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const body = await readBody(event)
  switch (getRouterParam(event, 'resource')) {
    case 'segments':
      return saveSegment(organizationId, parseInput(namedSchema, body).name)
    case 'workflows':
      return saveWorkflow(organizationId, parseInput(workflowSchema, body))
    case 'preview': {
      const data = parseInput(broadcastSchema, body)
      return { count: (await marketingRecipients(organizationId, data.segmentId)).length }
    }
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
