import { z } from 'zod'
import { manager, actor, changeSubscription, conflict, readSubscription } from '../../../utils/subscriptions'
import { parseInput } from '../../../utils/validation'
import { baseUrl, getStore } from '../../../utils/access'
import { billingClient } from '../../../utils/subscription-billing'

export default defineEventHandler(async (event) => {
  const { organizationId, session: identity } = await manager(event)
  const { mode } = await getStore()
  const input = parseInput(
    z.object({ family: z.string().min(1), organizationId: z.string().min(1), revision: z.number().int() }),
    await readBody(event)
  )
  const current = await readSubscription({ organizationId, mode, family: input.family })
  const b = current?.data.billing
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
