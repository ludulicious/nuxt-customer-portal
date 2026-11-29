import { rateLimit } from '@nuxt-customer-portal/products/server/utils/access'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { confirmContact, unsubscribeContact } from '../../../utils/consent'
import { permissionSchema } from '../../../../shared/validation'
import { liveMarketingEnabled } from '../../../utils/access'

export default defineEventHandler(async (event) => {
  const action = getRouterParam(event, 'action')
  if (action !== 'unsubscribe' && action !== 'confirm') {
    throw createError({ statusCode: 404 })
  }
  await rateLimit(`marketing-permission:${getRequestIP(event) || 'unknown'}`, 60)
  const query = getQuery(event)
  const body = await readBody(event)
  const oneClick = action === 'unsubscribe' && body?.['List-Unsubscribe'] === 'One-Click'
  const { token } = parseInput(permissionSchema, oneClick ? query : body)
  if (action === 'unsubscribe') {
    return unsubscribeContact(token)
  }
  if (!(await liveMarketingEnabled())) {
    throw createError({ statusCode: 503, message: 'Marketing confirmation is currently unavailable' })
  }
  return confirmContact(token)
})
