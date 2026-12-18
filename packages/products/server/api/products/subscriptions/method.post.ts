import { z } from 'zod'
import { manager, conflict, readSubscription } from '../../../utils/subscriptions'
import { parseInput } from '../../../utils/validation'
import { baseUrl, getStore } from '../../../utils/access'
import { billingClient } from '../../../utils/subscription-billing'
export default defineEventHandler(async (event) => {
  const { organizationId } = await manager(event)
  const { mode } = await getStore()
  const input = parseInput(
    z.object({ family: z.string().min(1), organizationId: z.string().min(1), revision: z.number().int() }),
    await readBody(event)
  )
  const current = await readSubscription({ organizationId, mode, family: input.family })
  const b = current?.data.billing
  if (organizationId !== input.organizationId || current?.revision !== input.revision || !b?.remote || !b.customer)
    conflict()
  const stripe = await billingClient(mode)
  const session = await stripe.checkout.sessions.create({
    mode: 'setup',
    customer: b.customer,
    payment_method_types: ['card'],
    metadata: { portalAgreement: current.id, remote: b.remote },
    success_url: baseUrl() + '/subscriptions?payment=pending',
    cancel_url: baseUrl() + '/subscriptions?payment=cancelled'
  })
  return { url: session.url }
})
