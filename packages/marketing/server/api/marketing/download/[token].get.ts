import { sendAsset } from '@nuxt-customer-portal/products/server/utils/storage'
import { liveMarketingEnabled } from '../../../utils/access'
import { sharedAsset } from '../../../utils/files'

export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff'
  })
  if (!(await liveMarketingEnabled())) {
    throw createError({ statusCode: 404 })
  }
  return sendAsset(event, await sharedAsset(getRouterParam(event, 'token') ?? ''), true)
})
