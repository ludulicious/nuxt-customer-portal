import { rateLimit } from '@nuxt-customer-portal/products/server/utils/access'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { confirmContact, readPreferences, unsubscribeContact, unsubscribePurpose } from '../../../utils/consent'
import { confirmTopicInvitation, readTopicInvitation } from '../../../utils/topic-invitations'
import { permissionSchema, topicWithdrawalSchema } from '../../../../shared/validation'
import { liveMarketingEnabled } from '../../../utils/access'

export default defineEventHandler(async (event) => {
  const action = getRouterParam(event, 'action')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await rateLimit(`marketing-permission:${getRequestIP(event) || 'unknown'}`, 60)
  const body = await readBody(event)
  switch (action) {
    case 'unsubscribe': {
      const oneClick = body?.['List-Unsubscribe'] === 'One-Click'
      const { token } = parseInput(permissionSchema, oneClick ? getQuery(event) : body)
      return unsubscribeContact(token, oneClick ? 'email-client' : 'unsubscribe-page')
    }
    case 'unsubscribe-preferences':
      return unsubscribeContact(parseInput(permissionSchema, body).token, 'preferences')
    case 'unsubscribe-topic': {
      const { token, purposeId } = parseInput(topicWithdrawalSchema, body)
      return unsubscribePurpose(token, purposeId)
    }
    case 'preferences':
    case 'confirm-details': {
      const { token } = parseInput(permissionSchema, body)
      return { preferences: await readPreferences(token, action === 'confirm-details') }
    }
    case 'confirm-topic-details': {
      const { token } = parseInput(permissionSchema, body)
      return { preferences: await readTopicInvitation(token) }
    }
    case 'confirm-topic':
    case 'confirm': {
      const { token } = parseInput(permissionSchema, body)
      if (!(await liveMarketingEnabled())) {
        throw createError({ statusCode: 503, message: 'Marketing confirmation is currently unavailable' })
      }
      return action === 'confirm-topic' ? confirmTopicInvitation(token) : confirmContact(token)
    }
    default:
      throw createError({ statusCode: 404 })
  }
})
