import { z } from 'zod'
import { baseUrl, getStore, rateLimit } from '../../../utils/access'
import { manager, readSubscription, conflict } from '../../../utils/subscriptions'
import { reconcileBilling } from '../../../utils/subscription-billing'
import { parseInput } from '../../../utils/validation'

const schema = z.object({
  organizationId: z.string().min(1),
  family: z.string().min(1).max(63),
  revision: z.number().int().positive()
})

export default defineEventHandler(async (event) => {
  const { organizationId, session } = await manager(event)
  const input = parseInput(schema, await readBody(event))
  if (input.organizationId !== organizationId || getHeader(event, 'origin') !== baseUrl()) {
    throw createError({ statusCode: 403, message: 'Checkout account changed' })
  }
  await rateLimit('subscription-return:' + session.user.id, 12)
  const { mode } = await getStore()
  const scope = { organizationId, mode, family: input.family }
  const current = await readSubscription(scope)
  if (!current) {
    conflict()
  }
  // The redirect is only a cue to check. Only Stripe and the stored agreement
  // determine which checkout to verify and whether access may be granted.
  if (
    current.revision === input.revision &&
    ((current.data.status === 'pending' && current.data.billing?.checkout) || current.data.billing?.portal?.action)
  ) {
    await reconcileBilling(current)
  }
  const latest = await readSubscription(scope)
  return {
    pending:
      latest?.revision === input.revision && (latest.data.status === 'pending' || !!latest.data.billing?.portal?.action)
  }
})
