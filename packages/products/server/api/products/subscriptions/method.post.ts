import { followUp } from '../../../utils/subscription-payments'
import { z } from 'zod'
import { manager, actor, changeSubscription, conflict, readSubscription } from '../../../utils/subscriptions'
import { parseInput } from '../../../utils/validation'
import { getStore } from '../../../utils/access'
import { billingClient, reconcileBilling } from '../../../utils/subscription-billing'

export default defineEventHandler(async (event) => {
  const { organizationId, session: identity } = await manager(event)
  const { mode } = await getStore()
  const input = parseInput(
    z.object({
      family: z.string().min(1),
      organizationId: z.string().min(1),
      revision: z.number().int(),
      abandon: z.boolean().optional()
    }),
    await readBody(event)
  )
  const current = await readSubscription({ organizationId, mode, family: input.family })
  const b = current?.data.billing
  if (b?.portal) {
    if (organizationId !== input.organizationId || !identity.user.emailVerified) {
      conflict()
    }
    let url: string | null = null
    await changeSubscription(
      { organizationId, mode, family: input.family },
      actor(identity),
      'Customer payment request',
      async (latest) => {
        if (!latest?.data.billing?.portal || latest.revision !== input.revision) {
          conflict()
        }
        if (input.abandon) {
          const b = latest.data.billing
          if (!b.setup || b.payer !== identity.user.id) {
            conflict()
          }
          const stripe = await billingClient(mode)
          const pending = await stripe.checkout.sessions.retrieve(b.setup)
          if (pending.status === 'open') {
            await stripe.checkout.sessions.expire(b.setup)
          }
          return null
        }
        url = await followUp(await billingClient(mode), latest, {
          organizationId,
          userId: identity.user.id,
          email: identity.user.email ?? conflict()
        })
        return latest.data
      },
      {},
      false
    )
    if (input.abandon) {
      await reconcileBilling(current!)
    }
    return { url }
  }
  conflict()
})
