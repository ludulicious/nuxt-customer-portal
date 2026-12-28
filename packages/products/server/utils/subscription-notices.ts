import { totals } from './subscription-payments'
import { createHash } from 'node:crypto'
import { sendPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { Subscription } from '../../shared/agreement'
import { trialCharge, trialReminder, subscriptionNotice } from '../../shared/subscription-trial'
import { formatMoney } from '../../shared/money'
import { rows, transaction } from './database'
import { baseUrl } from './access'
import { projection } from './subscriptions'
import { developmentSandboxEffectsEnabled } from './development'

export async function subscriptionNotices() {
  const [store] = await rows<{ default_locale: 'nl' | 'en'; mode: string }>(
    'SELECT default_locale,mode FROM products.store WHERE id=true'
  )
  if (!store || (store.mode === 'sandbox' && !developmentSandboxEffectsEnabled())) {
    return
  }
  const locale = store.default_locale
  const targets = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE mode=$1 AND data->>'status' IN ('trialing','past_due','suspended')`,
    [store.mode]
  )
  for (const { id, data, organizationId } of targets) {
    const reminder = trialReminder(data, Date.now())
    if (!reminder && !(data.graceEnd && ['past_due', 'suspended'].includes(data.status))) {
      continue
    }
    const terms = reminder ? trialCharge(data)! : (data.scheduled?.terms ?? data.terms)
    const amount = data.billing?.portal ? totals(terms, data.billing.portal).total : terms.amount
    const people = await rows<{ id: string; email: string }>(
      `SELECT u.id,u.email FROM public.member m JOIN public."user" u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.role IN ('owner','admin')`,
      [organizationId]
    )
    for (const person of people) {
      const key = createHash('sha256')
        .update(JSON.stringify([id, person.id, reminder, data.end, data.graceEnd]))
        .digest('hex')
      try {
        await transaction(async (tx) => {
          const result = await tx.query(
            'INSERT INTO products.subscription_notice(id,subscription_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [key, id]
          )
          if (!result.rowCount) {
            return
          }
          const action = reminder
            ? locale === 'nl'
              ? 'Je proefperiode gaat automatisch over in een betaald abonnement'
              : 'Your trial will automatically convert to a paid subscription'
            : locale === 'nl'
              ? 'Betaling mislukt. Controleer je betaalmethode.'
              : 'Payment failed. Check your payment method.'
          await sendPortalEmail({
            moduleId: 'products',
            definition: subscriptionNotice,
            locale,
            to: person.email,
            idempotencyKey: key,
            subjectPrefix: store.mode === 'sandbox' ? '[TEST] ' : undefined,
            values: {
              action,
              product: terms.title,
              amount: formatMoney(amount, terms.currency, locale),
              date: new Date((reminder ? data.end : data.graceEnd)!).toISOString(),
              url: baseUrl() + '/subscriptions'
            }
          })
        })
      } catch {
        console.error('Subscription notice pending', id)
      }
    }
  }
}
