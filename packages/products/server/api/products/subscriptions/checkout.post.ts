import { z } from 'zod'
import { trialLength } from '../../../../shared/subscription-trial'
import { createHash } from 'node:crypto'
import { manager, actor, conflict, changeSubscription } from '../../../utils/subscriptions'
import { selection, selectedOffer } from '../../../utils/subscription-offers'
import { parseInput } from '../../../utils/validation'
import { getStore } from '../../../utils/access'
import { createBillingCheckout, billingClient } from '../../../utils/subscription-billing'

export default defineEventHandler(async (event) => {
  const { session, organizationId } = await manager(event)
  const email = session.user.email
  if (!email || !session.user.emailVerified) {
    throw createError({ statusCode: 403, message: 'A verified checkout email is required' })
  }
  const input = parseInput(
    selection.extend({
      agreed: z.literal(true).optional(),
      total: z.number().int().positive().optional(),
      trialDays: z.number().int().nonnegative(),
      amount: z.number().int().positive()
    }),
    await readBody(event)
  )
  const store = await getStore(true)
  if (input.organizationId !== organizationId) {
    conflict()
  }
  const scope = { organizationId, mode: store.mode, family: input.family }
  let url: string | null = null
  const key = createHash('sha256')
    .update(JSON.stringify([organizationId, input.version, input.revision, session.user.id]))
    .digest('hex')
  await changeSubscription(
    scope,
    actor(session),
    'Stripe Checkout',
    async (current, tx) => {
      let terms = await selectedOffer(input, store, tx)
      const assigned =
        current?.data.status === 'pending' && !current.data.billing && current.data.terms.version === input.version
      if (assigned && current) {
        terms = current.data.terms
      }
      if ((current?.data.status === 'pending' ? current.data.terms.amount : terms.amount) !== input.amount) {
        conflict('Price changed')
      }
      if (trialLength(terms, current?.data) !== input.trialDays) {
        conflict('Trial eligibility changed')
      }
      if (terms.interval === 'free' || !store.online_payment) {
        conflict()
      }
      if (current?.data.status === 'pending' && current.data.terms.version === input.version && current.data.billing) {
        if (current.data.billing.payer && current.data.billing.payer !== session.user.id) {
          conflict('Only the original payer can resume this checkout')
        }
        const checkout = await (
          await billingClient(store.mode)
        ).checkout.sessions.retrieve(current.data.billing.checkout)
        if (
          checkout.status !== 'open' ||
          !checkout.url ||
          checkout.mode !== (current.data.billing.portal ? (input.trialDays ? 'setup' : 'payment') : 'subscription') ||
          checkout.livemode !== (store.mode === 'live') ||
          (current.data.billing.portal ? checkout.metadata?.portalPayment : checkout.metadata?.portalAgreement) !==
            current.id ||
          checkout.metadata?.version !== input.version
        ) {
          conflict()
        }
        url = checkout.url
        return null
      }
      if (
        (current?.revision ?? 0) !== input.revision ||
        (current &&
          ((!assigned && !['free', 'cancelled', 'expired'].includes(current.data.status)) ||
            current.data.billing ||
            (current.data.status === 'free' && !current.data.terms.changes)))
      ) {
        conflict()
      }
      return {
        terms,
        status: 'pending',
        start: new Date().toISOString(),
        end: null,
        trialUsed: current?.data.trialUsed ?? false,
        previousFree: current?.data.status === 'free' ? current.data : current?.data.previousFree
      }
    },
    input.choices,
    true,
    async (data, id) => {
      if (!input.agreed || !input.total) {
        conflict('Confirm the subscription total and payment terms')
      }
      url = await createBillingCheckout(
        data,
        store,
        id,
        key,
        {
          organizationId,
          userId: session.user.id,
          email,
          name: session.user.name || undefined
        },
        input.total
      )
    },
    key
  )
  return { url: url as string | null }
})
