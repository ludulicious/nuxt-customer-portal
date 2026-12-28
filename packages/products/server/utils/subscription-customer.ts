import type Stripe from 'stripe'
import { countryCodes } from '../../shared/countries'
import type { Scope } from '../../shared/agreement'
import { rows } from './database'

export interface CheckoutBuyer {
  organizationId: string
  userId: string
  email: string
  name?: string
}

// Checkout saves the selected ISO country on the last line. Older profiles
// can contain arbitrary address text, so never guess the country from locale.
export function stripeAddress(address: string): Stripe.AddressParam | undefined {
  const lines = address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const country = lines.pop()
  if (!country || !countryCodes.includes(country) || !lines.length) {
    return
  }
  const text = lines.join(', ')
  const dutch = country === 'NL' && text.match(/^(.+?)[,\s]+(\d{4})\s*([a-z]{2})[,\s]+(.+)$/i)
  if (dutch) {
    const [, street, digits, letters, city] = dutch
    return { country, line1: street, postal_code: digits + ' ' + letters!.toUpperCase(), city }
  }
  return { country, line1: lines[0], ...(lines.length > 1 ? { line2: lines.slice(1).join(', ') } : {}) }
}

export async function subscriptionCustomer(
  stripe: Stripe,
  mode: Scope['mode'],
  buyer: CheckoutBuyer,
  currency: string,
  key: string
) {
  // A shared email or organization alone does not grant access to another payer's saved cards.
  const [previous] = await rows<{ customer: string }>(
    `SELECT COALESCE(e.current_state->'billing'->>'customer',s.data->'billing'->>'customer') AS customer
     FROM products.subscription s JOIN products.subscription_event e ON e.subscription_id=s.id
     WHERE s.organization_id=$1 AND s.mode=$2 AND e.actor->>'effective'=$3
       AND e.reason='Stripe Checkout' AND e.current_state->'terms'->>'currency'=$4
       AND (e.current_state->'billing'->>'payer'=$3 OR
         (e.current_state->'billing'->>'customer' IS NULL
          AND e.current_state->'billing'->>'checkout'=s.data->'billing'->>'checkout'
          AND s.data->'billing'->>'customer' IS NOT NULL))
     ORDER BY e.created_at DESC LIMIT 1`,
    [buyer.organizationId, mode, buyer.userId, currency]
  )
  if (previous?.customer) {
    const existing = await stripe.customers.retrieve(previous.customer, { expand: ['tax'] }).catch((error) => {
      if (error.code !== 'resource_missing') {
        throw error
      }
      return null
    })
    if (
      existing &&
      !existing.deleted &&
      existing.livemode === (mode === 'live') &&
      existing.email?.toLowerCase() === buyer.email.toLowerCase() &&
      (!existing.currency || existing.currency.toUpperCase() === currency)
    ) {
      return existing
    }
  }

  const [profile] = await rows<{ name: string; address: string }>(
    'SELECT official_name AS name,address FROM clients.client_profile WHERE organization_id=$1 AND archived_at IS NULL',
    [buyer.organizationId]
  )
  return stripe.customers.create(
    {
      email: buyer.email,
      name: profile?.name || buyer.name,
      address: profile ? stripeAddress(profile.address) : undefined,
      expand: ['tax']
    },
    { idempotencyKey: 'customer:' + key }
  )
}
