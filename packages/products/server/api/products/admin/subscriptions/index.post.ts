import { admin, getStore } from '../../../../utils/access'
import { actor, changeSubscription, readSubscription, conflict } from '../../../../utils/subscriptions'
import { parseInput } from '../../../../utils/validation'
import { selectedOffer } from '../../../../utils/subscription-offers'
import { cancellation } from '../../../../utils/subscription-free'
import { updateBilling, reconcileBilling } from '../../../../utils/subscription-billing'
import { adminCommand } from '../../../../../shared/subscription-admin'
import { freeAgreement, lifecycle } from '../../../../../shared/agreement'

export default defineEventHandler(async (event) => {
  const { session } = await admin(event)
  const store = await getStore()
  const input = parseInput(adminCommand, await readBody(event))
  const { organizationId, family, action } = input
  const scope = { organizationId, mode: store.mode, family }
  if (action === 'retry') {
    const current = await readSubscription(scope)
    if (!current?.data.billing) {
      conflict()
    }
    await reconcileBilling(current)
    return { ok: true }
  }
  await changeSubscription(
    scope,
    actor(session),
    action + ' — ' + input.reason,
    async (current, tx) => {
      const client = await tx.query("SELECT id FROM public.organization WHERE id=$1 AND organization_type='CLIENT'", [
        organizationId
      ])
      if (!client.rowCount || (current?.revision ?? 0) !== input.revision) {
        conflict()
      }
      const data = current?.data
      const now = Date.now()
      if (action === 'assign') {
        const terms = await selectedOffer({ ...input, choices: {} }, store, tx)
        if (
          data?.billing &&
          data.end &&
          ['active', 'trialing'].includes(data.status) &&
          !data.scheduled &&
          !data.upgrade
        ) {
          if (input.amount !== null && terms.interval !== 'free') {
            terms.amount = input.amount
          }
          if (input.rights) {
            terms.rights = input.rights
              .split(',')
              .map((r) => r.trim())
              .filter(Boolean)
          }
          return { ...data, scheduled: { at: data.end, terms, choices: {} } }
        }
        if (data?.billing || (data && !['cancelled', 'free', 'expired', 'pending'].includes(data.status))) {
          conflict()
        }
        if (terms.interval === 'free') {
          return freeAgreement(data, terms, now)
        }
        if (input.amount !== null) {
          terms.amount = input.amount
        }
        if (input.rights) {
          terms.rights = input.rights
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean)
        }
        return {
          terms,
          status: 'pending',
          start: new Date(now).toISOString(),
          end: null,
          trialUsed: data?.trialUsed ?? false,
          previousFree: data?.status === 'free' ? data : data?.previousFree
        }
      }
      if (!data || data.status === 'pending') {
        conflict()
      }
      if (action === 'rights') {
        return {
          ...data,
          terms: {
            ...data.terms,
            rights: input.rights
              .split(',')
              .map((r) => r.trim())
              .filter(Boolean)
          }
        }
      }
      if (action === 'cancel') {
        return cancellation(data, store, tx, {})
      }
      try {
        return lifecycle(data, action, now, input.days)
      } catch {
        conflict()
      }
    },
    {},
    true,
    async (next, _id, current) => {
      if (current) {
        await updateBilling(scope, current, next)
      }
    }
  )
  return { ok: true }
})
