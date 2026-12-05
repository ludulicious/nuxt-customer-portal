import { createError, type H3Event } from 'h3'
import { admin } from '@nuxt-customer-portal/products/server/utils/access'
import { isPortalDemo } from '@nuxt-customer-portal/core/server/utils/demo'

let isEnabled = async () => true
export function setMarketingAvailability(check: () => Promise<boolean>) {
  isEnabled = check
}
export const marketingEnabled = () => isEnabled()
export const liveMarketingEnabled = async () => !isPortalDemo() && (await marketingEnabled())

export async function marketingAdmin(event: H3Event) {
  const context = await admin(event)
  if (!(await marketingEnabled())) {
    throw createError({ statusCode: 404, message: 'Marketing is not enabled' })
  }
  return context
}
