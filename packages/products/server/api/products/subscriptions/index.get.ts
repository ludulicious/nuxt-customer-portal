import { subscriptionUsage } from '../../../utils/subscription-usage'
import { effectiveRights } from '../../../../shared/agreement'
import { manager, projection, subscriptionExtensions } from '../../../utils/subscriptions'
import { getStore } from '../../../utils/access'
import { offers } from '../../../utils/subscription-offers'
import { rows } from '../../../utils/database'
import type { Subscription } from '../../../../shared/agreement'
import type { SubscriptionAccount } from '../../../../shared/subscription-account'

export default defineEventHandler(async (event): Promise<SubscriptionAccount> => {
  const { organizationId } = await manager(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const store = await getStore()
  const current = await rows<Subscription & { failed: boolean }>(
    `SELECT ${projection},billing_error IS NOT NULL AS failed FROM products.subscription WHERE organization_id=$1 AND mode=$2 ORDER BY family`,
    [organizationId, store.mode]
  )
  const plans = await offers(store, getQuery(event).locale === 'nl' ? 'nl' : 'en', String(getQuery(event).plan || ''))
  const choices = (
    await Promise.all([...subscriptionExtensions.values()].map((e) => e.choices?.(organizationId) ?? []))
  ).flat()
  return {
    organizationId,
    mode: store.mode,
    choices,
    overriddenVersions: plans
      .filter((t) =>
        current.some(
          (c) =>
            c.data.status === 'pending' &&
            c.data.terms.version === t.version &&
            (c.data.terms.amount !== t.amount || JSON.stringify(c.data.terms.rights) !== JSON.stringify(t.rights))
        )
      )
      .map((t) => t.version),
    plans: plans
      .filter((t) => store.online_payment || t.interval === 'free')
      .map(
        (t) => current.find((c) => c.data.status === 'pending' && c.data.terms.version === t.version)?.data.terms ?? t
      ),
    subscriptions: await Promise.all(
      current.map(async (record) => {
        const { family, revision, data, failed } = record
        const { billing, previousFree, ...safe } = data
        return {
          family,
          revision,
          data: safe,
          failed,
          rights: effectiveRights(data),
          usage: await subscriptionUsage(record),
          canPay: !!billing?.remote
        }
      })
    )
  }
})
