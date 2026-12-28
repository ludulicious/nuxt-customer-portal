import { followUp } from '../../../utils/subscription-payments'
import { z } from 'zod'
import { manager, actor, changeSubscription, conflict, readSubscription } from '../../../utils/subscriptions'
import { parseInput } from '../../../utils/validation'
import { baseUrl, getStore } from '../../../utils/access'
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
  if (organizationId !== input.organizationId || current?.revision !== input.revision || !b?.remote || !b.customer) {
    conflict()
  }
  const stripe = await billingClient(mode)
  const session = await stripe.checkout.sessions.create({
    mode: 'setup',
    currency: current.data.terms.currency.toLowerCase(),
    customer: b.customer,
    payment_method_types: ['card'],
    metadata: { portalAgreement: current.id, remote: b.remote },
    success_url: baseUrl() + '/subscriptions?payment=pending',
    cancel_url: baseUrl() + '/subscriptions?payment=cancelled'
  })
  if (!session.url) {
    conflict()
  }
  await changeSubscription(
    { organizationId, mode, family: input.family },
    actor(identity),
    'Payment method requested',
    async (latest) => {
      if (!latest?.data.billing || latest.revision !== input.revision) {
        conflict()
      }
      latest.data.billing.setup = session.id
      return latest.data
    },
    {},
    false
  )
  return { url: session.url }
})
