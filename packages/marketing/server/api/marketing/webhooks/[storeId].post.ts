import { handleMarketingWebhook } from '../../../utils/delivery'

export default defineEventHandler(async (event) => {
  const id = getHeader(event, 'svix-id'),
    timestamp = getHeader(event, 'svix-timestamp'),
    signature = getHeader(event, 'svix-signature')
  if (!id || !timestamp || !signature) {
    throw createError({ statusCode: 400, message: 'Missing webhook signature' })
  }
  const payload = await readRawBody(event)
  if (!payload) {
    throw createError({ statusCode: 400, message: 'Missing webhook body' })
  }
  return handleMarketingWebhook(getRouterParam(event, 'storeId')!, payload, { id, timestamp, signature })
})
