import type { OrderIntegration } from '@nuxt-customer-portal/products/server/utils/contracts'
import { createCommerceDocument } from '@nuxt-customer-portal/invoices/server/utils/commerce'
import { splitInclusiveTax } from '@nuxt-customer-portal/invoices/server/utils/deferred-tax'

export const subscriptionTotals: NonNullable<OrderIntegration['subscriptionTotals']> = (amount, inclusive, rate) => {
  if (inclusive) {
    return splitInclusiveTax(amount, rate)
  }
  const tax = Math.round((amount * rate) / 10000)
  return { net: amount, tax, total: amount + tax }
}

export const subscriptionInvoice: NonNullable<OrderIntegration['subscriptionInvoice']> = async (tx, input) => {
  const { clientId, profile, payment, title, currency, net, tax, total, originalInvoiceId, refunded } = input
  const { storeId, locale, rate } = profile
  const {
    rows: [store]
  } = await tx.query('SELECT actor_id FROM products.store WHERE organization_id=$1', [storeId])
  if (!store) {
    throw new Error('Subscription store changed')
  }
  const taxDetails = {
    taxIds: profile.vat ? [{ value: profile.vat }] : [],
    taxes: [{ amount: tax, rate: { display_name: locale === 'nl' ? 'Btw' : 'VAT', percentage: rate / 100 } }]
  }
  const id = await createCommerceDocument(tx, {
    reference: 'subscription:' + payment + (refunded ? ':refund:' + refunded : ''),
    originalInvoiceId,
    storeId,
    clientId,
    actorId: store.actor_id,
    title,
    currency,
    net,
    tax,
    total,
    taxDetails,
    recipientName: profile.name,
    address: profile.address,
    email: profile.email,
    locale,
    paymentReference: payment,
    lines: [{ description: title, quantity: 1, net, tax, taxDetails, vatRateBasisPoints: rate }]
  })
  const {
    rows: [doc]
  } = await tx.query<{ number: string }>('SELECT number FROM invoices.invoice WHERE id=$1', [id])
  return { id, number: doc!.number }
}
