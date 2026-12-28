import { followUp, previewUpgrade } from '../../../utils/subscription-payments'
import { billingClient } from '../../../utils/subscription-billing'
import { z } from 'zod'
import { manager, actor, conflict, changeSubscription } from '../../../utils/subscriptions'
import { selectedOffer, selection } from '../../../utils/subscription-offers'
import { parseInput } from '../../../utils/validation'
import { getStore } from '../../../utils/access'
import { cancellation } from '../../../utils/subscription-free'
import { updateBilling, upgradePrice } from '../../../utils/subscription-billing'
import { freeAgreement } from '../../../../shared/agreement'
import { upgradeNow, type ChangePreview } from '../../../../shared/subscription-account'

const command = selection.extend({
  cancel: z.boolean(),
  confirm: z.boolean(),
  date: z.number().int().optional(),
  amount: z.number().int().optional(),
  targetVersion: z.string().optional()
})
export default defineEventHandler(async (event) => {
  const { session, organizationId } = await manager(event)
  const input = parseInput(command, await readBody(event))
  const store = await getStore()
  if (input.organizationId !== organizationId) {
    conflict()
  }
  const scope = { organizationId, mode: store.mode, family: input.family }
  let preview: ChangePreview | undefined
  const now = Date.now(),
    date = input.date ?? Math.floor(now / 1000)
  if (date > now / 1000 || now / 1000 - date > 300) {
    conflict()
  }
  await changeSubscription(
    scope,
    actor(session),
    input.cancel ? 'Customer cancellation' : 'Customer plan change',
    async (current, tx) => {
      if (!current || current.revision !== input.revision || current.data.upgrade) {
        conflict()
      }
      const data = current.data
      if (['pending', 'expired', 'cancelled'].includes(data.status)) {
        conflict()
      }
      const target = input.cancel ? null : await selectedOffer(input, store, tx)
      if (
        target &&
        (!data.terms.changes ||
          data.scheduled ||
          !['active', 'trialing', 'free'].includes(data.status) ||
          target.version === data.terms.version ||
          (target.interval !== 'free' && (!store.online_payment || target.currency !== data.terms.currency)))
      ) {
        conflict()
      }
      const immediate = !!target && upgradeNow(data, target)
      const amount = immediate
        ? data.billing?.portal
          ? previewUpgrade(data, target!, date)
          : (await upgradePrice(current, target!, date, true))!
        : 0
      const next = input.cancel
        ? await cancellation(data, store, tx, input.choices, now)
        : data.status === 'free' && target?.interval === 'free'
          ? freeAgreement(data, target, now)
          : immediate
            ? { ...data, upgrade: target! }
            : data.end && Date.parse(data.end) > now
              ? { ...data, scheduled: { at: data.end, terms: target, choices: input.choices } }
              : conflict()
      const destination = input.cancel
        ? (next.scheduled?.terms ?? (next.status === 'free' ? next.terms : null))
        : target
      preview = {
        date,
        immediate,
        amount,
        currency: data.terms.currency,
        at: next.scheduled?.at ?? new Date(now).toISOString(),
        target: destination
      }
      if (!input.confirm) {
        return null
      }
      if (input.amount !== amount || input.targetVersion !== (destination?.version ?? '')) {
        conflict()
      }
      return next
    },
    input.choices,
    true,
    async (next, _id, current) => {
      if (!current) {
        conflict()
      }
      if (next.upgrade && next.billing?.portal && preview) {
        if (!session.user.emailVerified) conflict()
        preview.url = await followUp(
          await billingClient(store.mode),
          { ...current, data: next },
          { organizationId, userId: session.user.id, email: session.user.email ?? conflict() },
          { amount: preview.amount, date }
        )
      } else if (next.upgrade) {
        await upgradePrice(current, next.upgrade, date, false)
      } else {
        await updateBilling(scope, current, next)
      }
    }
  )
  return preview
})
