import { billingRate, totals } from '../../../utils/subscription-payments'
import { subscriptionUsage } from '../../../utils/subscription-usage'
import { effectiveRights } from '../../../../shared/agreement'
import { subscriptionBenefits } from '../../../../shared/subscription-benefits'
import { manager, projection, subscriptionExtensions } from '../../../utils/subscriptions'
import { getStore } from '../../../utils/access'
import { offers } from '../../../utils/subscription-offers'
import { rows } from '../../../utils/database'
import type { Subscription } from '../../../../shared/agreement'
import type { AccountPlan, SubscriptionAccount } from '../../../../shared/subscription-account'

export default defineEventHandler(async (event): Promise<SubscriptionAccount> => {
  const { organizationId, session } = await manager(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const store = await getStore()
  const [billing] = await rows<NonNullable<SubscriptionAccount['billing']>>(
    'SELECT official_name AS name,address,vat_number AS "vatNumber" FROM clients.client_profile WHERE organization_id=$1 AND archived_at IS NULL',
    [organizationId]
  )

  const current = await rows<Subscription & { failed: boolean; invoices: AccountPlan['invoices'] }>(
    `SELECT ${projection},billing_error IS NOT NULL AS failed,
     COALESCE((SELECT jsonb_agg(i.receipt ORDER BY i.revision DESC) FROM products.subscription_event i
       WHERE i.subscription_id=s.id AND i.receipt->>'url' IS NOT NULL), '[]') AS invoices
     FROM products.subscription s WHERE organization_id=$1 AND mode=$2 ORDER BY family`,
    [organizationId, store.mode]
  )
  const locale = getQuery(event).locale === 'nl' ? 'nl' : 'en'
  const plans = await offers(store, locale, String(getQuery(event).plan || ''))
  const rate = await billingRate(store, billing?.address)
  const prices: SubscriptionAccount['prices'] = {}
  for (const plan of plans) {
    if (plan.interval === 'free') {
      continue
    }
    const existing = current.find((c) => c.family === plan.family)?.data
    const price = existing?.status === 'pending' && existing.terms.version === plan.version ? existing.terms : plan
    const selectedRate = existing?.billing?.portal?.rate ?? rate
    if (selectedRate !== undefined) {
      prices[plan.version] = totals(price, { rate: selectedRate })
    }
  }
  const choices = (
    await Promise.all([...subscriptionExtensions.values()].map((e) => e.choices?.(organizationId) ?? []))
  ).flat()
  return {
    organizationId,
    billing: getQuery(event).plan ? billing : undefined,
    prices,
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
        const rights = effectiveRights(data)
        const source = data.status === 'pending' && previousFree ? previousFree.terms : data.terms
        const rightLabels = source.rightLabels ?? plans.find((p) => p.productId === source.productId)?.rightLabels
        return {
          family,
          revision,
          data: safe,
          invoices: record.invoices,
          failed,
          nextAttempt:
            data.status === 'past_due' && !billing?.portal?.intent && !billing?.setup
              ? billing?.portal?.recovery?.nextAttempt
              : undefined,
          rights,
          benefits: subscriptionBenefits({ rights, rightLabels }, locale),
          usage: await subscriptionUsage(record),
          awaitingPayment: (data.status === 'pending' && !!billing?.checkout) || !!billing?.portal?.action,
          canPay:
            !!billing?.portal &&
            billing.payer === session.user.id &&
            !data.suspendedFrom &&
            !billing.portal.intent &&
            data.status !== 'pending'
        }
      })
    )
  }
})
