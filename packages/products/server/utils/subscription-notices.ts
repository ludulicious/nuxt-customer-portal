import { totals } from './subscription-payments'
import { createHash } from 'node:crypto'
import { sendPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { Subscription } from '../../shared/agreement'
import { trialCharge, trialReminder, subscriptionNotice } from '../../shared/subscription-trial'
import { formatMoney } from '../../shared/money'
import { rows, transaction } from './database'
import { storeOrigin } from './store-origin'
import { projection } from './subscription-ledger'
import { recoveryNotice } from '../../shared/subscription-recovery'
import { developmentSandboxEffectsEnabled } from './development'

const actions = {
  trial: [
    'Your trial will automatically convert to a paid subscription',
    'Je proefperiode gaat automatisch over in een betaald abonnement'
  ],
  failure: ['Payment failed. Please check your payment method.', 'Betaling mislukt. Controleer je betaalmethode.'],
  reminder: [
    'Payment reminder. Pay before the deadline to keep your plan.',
    'Betalingsherinnering. Betaal voor de uiterste datum om je abonnement te behouden.'
  ],
  final: [
    'Final reminder. Pay before the deadline to keep your plan.',
    'Laatste herinnering. Betaal voor de uiterste datum om je abonnement te behouden.'
  ],
  free: [
    'Payment was not received. You are now on the free plan.',
    'We hebben geen betaling ontvangen. Je gebruikt nu het gratis abonnement.'
  ],
  suspended: [
    'Payment was not received. Your access has been suspended.',
    'We hebben geen betaling ontvangen. Je toegang is opgeschort.'
  ]
} as const

export async function subscriptionNotices(
  now = Date.now(),
  send: (input: Parameters<typeof sendPortalEmail>[0]) => Promise<unknown> = sendPortalEmail
) {
  const [store] = await rows<{ default_locale: 'nl' | 'en'; mode: string }>(
    'SELECT default_locale,mode FROM products.store WHERE id=true'
  )
  if (!store || (store.mode === 'sandbox' && !developmentSandboxEffectsEnabled())) {
    return
  }
  const targets = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE mode=$1 AND
      (data->>'status' IN ('trialing','past_due','suspended') OR data->>'paymentFallbackAt' IS NOT NULL)`,
    [store.mode]
  )
  for (const { id, data, organizationId, revision } of targets) {
    const reminder = trialReminder(data, now)
    const notice = reminder ? { kind: 'trial' as const, date: data.end! } : recoveryNotice(data, now)
    if (!notice) {
      continue
    }
    const locale = data.billing?.portal?.locale ?? store.default_locale
    const action = actions[notice.kind][locale === 'nl' ? 1 : 0]
    const terms = reminder ? trialCharge(data)! : (data.scheduled?.terms ?? data.terms)
    const amount = data.billing?.portal ? totals(terms, data.billing.portal).total : terms.amount
    const people = await rows<{ id: string; email: string }>(
      `SELECT u.id,u.email FROM public.member m JOIN public."user" u ON u.id=m.user_id WHERE m.organization_id=$1 AND m.role IN ('owner','admin')`,
      [organizationId]
    )
    for (const person of people) {
      // Reuse existing keys for trials and first declines across deployments.
      const event =
        reminder || notice.kind === 'failure'
          ? [reminder, data.end, data.graceEnd]
          : [notice.kind, notice.date, 'offset' in notice ? notice.offset : null]
      const key = createHash('sha256')
        .update(JSON.stringify([id, person.id, ...event]))
        .digest('hex')
      try {
        await transaction(async (tx) => {
          const result = await tx.query(
            `INSERT INTO products.subscription_notice(id,subscription_id,renewal_kind,renewal_at)
             SELECT $1,s.id,$4,CASE WHEN $4='free' THEN (
               SELECT (e.previous->>'end')::timestamptz FROM products.subscription_event e
               WHERE e.subscription_id=s.id AND e.current_state->>'paymentFallbackAt'=s.data->>'paymentFallbackAt'
                 AND e.previous->>'end' IS NOT NULL
               ORDER BY e.revision DESC LIMIT 1
             ) WHEN $4 IS NOT NULL THEN (s.data->>'end')::timestamptz END
             FROM products.subscription s WHERE s.id=$2 AND s.revision=$3 ON CONFLICT DO NOTHING`,
            [key, id, revision, notice.kind === 'trial' ? null : notice.kind]
          )
          if (!result.rowCount) {
            return
          }
          await send({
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
              date: new Date(notice.date).toLocaleString(locale, {
                dateStyle: 'long',
                timeStyle: 'long',
                timeZone: 'UTC'
              }),
              url: storeOrigin() + '/subscriptions'
            }
          })
        })
      } catch {
        console.error('Subscription notice pending', id)
      }
    }
  }
}
