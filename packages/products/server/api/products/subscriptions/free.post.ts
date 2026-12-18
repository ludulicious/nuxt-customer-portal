import { manager, actor, conflict, changeSubscription } from '../../../utils/subscriptions'
import { selection, selectedOffer } from '../../../utils/subscription-offers'
import { parseInput } from '../../../utils/validation'
import { getStore } from '../../../utils/access'
import { freeAgreement } from '../../../../shared/agreement'

export default defineEventHandler(async (event) => {
  const { session, organizationId } = await manager(event)
  const input = parseInput(selection, await readBody(event))
  const store = await getStore(true)
  if (input.organizationId !== organizationId) {
    conflict()
  }
  await changeSubscription(
    { organizationId, mode: store.mode, family: input.family },
    actor(session),
    'Free enrolment',
    async (current, tx) => {
      if (current?.data.status === 'free' && current.data.terms.version === input.version) {
        return null
      }
      if (
        (current?.revision ?? 0) !== input.revision ||
        (current && !['expired', 'cancelled'].includes(current.data.status))
      ) {
        conflict()
      }
      const terms = await selectedOffer(input, store, tx)
      if (terms.interval !== 'free') {
        conflict()
      }
      return freeAgreement(current?.data, terms, Date.now())
    },
    input.choices
  )
  return { ok: true }
})
