import { requireSession } from '@nuxt-customer-portal/core/server/portal'
import { provisionFirstPurchaseClient } from '@nuxt-customer-portal/clients/server/utils/purchase-client'
import { localeSchema, subscriptionBillingSchema } from '../../../../shared/validation'
import { baseUrl, getStore, rateLimit } from '../../../utils/access'
import { transaction } from '../../../utils/database'
import { selectedOffer, selection } from '../../../utils/subscription-offers'
import { parseInput } from '../../../utils/validation'

const schema = selection.pick({ productId: true, version: true, family: true }).extend({
  billing: subscriptionBillingSchema,
  locale: localeSchema
})

export default defineEventHandler(async (event) => {
  const { user } = await requireSession(event)
  const mode = process.env.PORTAL_REGISTRATION_MODE || useRuntimeConfig().portalAuth.registrationMode
  if (mode !== 'open' || getHeader(event, 'origin') !== baseUrl() || !user.emailVerified) {
    throw createError({ statusCode: 403, message: 'Verified checkout account required' })
  }
  await rateLimit('subscription-client:' + user.id, 10)
  const input = parseInput(schema, await readBody(event))
  const { billing } = input
  if (user.email?.toLowerCase() !== billing.email) {
    throw createError({ statusCode: 403, message: 'Checkout account changed' })
  }
  const store = await getStore(true)
  return transaction(async (tx) => {
    await selectedOffer(input, store, tx)
    const organizationId = await provisionFirstPurchaseClient(
      tx,
      { ...billing, address: [billing.address, billing.country].join('\n') },
      user.id,
      input.locale
    )
    return { organizationId }
  })
})
