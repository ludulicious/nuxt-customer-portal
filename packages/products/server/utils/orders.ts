import { publicOrderPath } from '../../shared/purchase-media'
import { canFulfillOrderLine } from '../../shared/fulfillment'
import { purchaseLinks } from '../../shared/links'
import { downloadLinksMarkdown } from '../../shared/downloads'
import { purchaseDownloads, orderDownloadToken } from '@nuxt-customer-portal/products/server/utils/downloads'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { randomUUID } from 'node:crypto'
import { createError, type H3Event } from 'h3'
import { getSession, requireSession } from '@nuxt-customer-portal/core/server/portal'
import { requireAllowedClientType } from '@nuxt-customer-portal/clients/server/utils/client-configuration'
import { provisionPurchaseClient } from '@nuxt-customer-portal/clients/server/utils/purchase-client'
import { sendPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import { sendEmail } from '@nuxt-customer-portal/core/server/utils/email'
import { getPersonalAccountInvitationEmailContent } from '@nuxt-customer-portal/core/server/utils/email-texts'
import { emailRecipientName } from '@nuxt-customer-portal/core/shared/email-recipient'
import type { Order, OrderLine } from '../../shared/types'
import { checkoutSchema, hasRequiredPrices } from '../../shared/validation'
import { effectivePricing } from '../../shared/offers'
import { resolveCheckoutReturnUrl } from '../../shared/checkout-query'
import { purchaseConfirmationEmail } from '../../shared/emails'
import { checkoutReturnPath } from './checkout-return'
import { captureCheckoutForm, checkoutMarketingReady, resolveCheckoutForm } from './checkout-forms'
import { rows, transaction } from './database'
import { getStore, hash, baseUrl, type Store } from './access'
import { getProduct, selectCopy } from './catalog'
import { stripeProvider } from './payments'
import {
  optionalOrderIntegration,
  orderIntegration,
  runOrderFulfillmentHooks,
  planningOrderIntegration
} from './contracts'
import { developmentSandboxEffectsEnabled } from './development'
import { notifyStoreOwners } from './order-notifications'

export async function getOrder(id: string, tx?: Parameters<typeof rows>[2]) {
  const [order] = await rows<Order>('SELECT * FROM products.orders WHERE id=$1', [id], tx)
  if (!order) {
    return undefined
  }
  order.lines = await rows('SELECT * FROM products.order_line WHERE order_id=$1 ORDER BY position', [id], tx)
  await attachPaymentState(order, tx)
  return order
}
export async function attachPaymentState(order: Order, tx?: Parameters<typeof rows>[2]) {
  if (order.snapshot.paymentMethod === 'invoice') {
    const state = order.invoice_id ? await optionalOrderIntegration()?.paymentState?.(order.invoice_id, tx) : undefined
    order.invoiceStatus = state?.status
    order.paidAmount = state?.paid || 0
    order.outstandingAmount = state?.outstanding ?? order.total ?? 0
    order.paymentStatus = order.outstandingAmount === 0 ? 'paid' : order.paidAmount > 0 ? 'partial' : 'unpaid'
  }
}

export async function fulfillOrder(storeId: string, id: string) {
  await transaction(async (tx) => {
    const [owned] = await rows(
      'SELECT id FROM products.orders WHERE id=$1 AND store_id=$2 FOR UPDATE',
      [id, storeId],
      tx
    )
    if (!owned) {
      throw createError({ statusCode: 404, message: 'Order not found' })
    }
    const order = (await getOrder(id, tx))!
    const eligible = order.lines.filter((line) => canFulfillOrderLine(order, line))
    if (!eligible.length) {
      throw createError({ statusCode: 409, message: 'This order has no items eligible for manual fulfillment' })
    }
    await rows(
      'UPDATE products.order_line SET fulfilled=true WHERE order_id=$1 AND id=ANY($2::text[])',
      [id, eligible.map((line) => line.id)],
      tx
    )
  })
}

async function acceptImmediateOrder(
  tx: Parameters<Parameters<typeof transaction>[0]>[0],
  order: Order,
  deferred: boolean,
  processSandboxEffects: boolean
) {
  await tx.query('SELECT id FROM products.orders WHERE id=$1 FOR UPDATE', [order.id])
  const current = await getOrder(order.id, tx)
  if (current?.status !== 'pending') {
    if (!current || !['paid', 'accepted'].includes(current.status)) {
      throw createError({ statusCode: 409, message: 'Order is no longer available' })
    }
    return
  }
  if (deferred) {
    current.snapshot.acceptedAt = new Date().toISOString()
  } else {
    current.snapshot.paymentCompletedAt = new Date().toISOString()
  }
  const total = deferred ? order.lines[0]!.unit_amount * order.lines[0]!.quantity : 0
  await tx.query(
    `UPDATE products.orders SET snapshot=$2,status=$3,total=$4,net=$4,tax=0,processing=$5,notified=$6 WHERE id=$1`,
    [
      order.id,
      current.snapshot,
      deferred ? 'accepted' : 'paid',
      total,
      order.snapshot.storeMode === 'sandbox' && !processSandboxEffects ? 'complete' : 'pending',
      order.snapshot.storeMode === 'sandbox' && !processSandboxEffects
    ]
  )
  await tx.query(
    'UPDATE products.order_line SET total=unit_amount*quantity,net=unit_amount*quantity,tax=0 WHERE order_id=$1',
    [order.id]
  )
}

export async function createCheckout(event: H3Event, body: unknown) {
  const input = parseInput(checkoutSchema, body),
    store = await getStore(true)
  input.returnUrl = resolveCheckoutReturnUrl(input.returnUrl, store.checkout_appearance.returnUrl, baseUrl())
  if (store.mode === 'live') {
    await orderIntegration().assertReady(store.organization_id)
  }
  await requireAllowedClientType(input.billing.type)
  const session = await getSession(event)
  const buyerId =
    session?.user.emailVerified && session.user.email?.toLowerCase() === input.billing.email ? session.user.id : null
  if (input.billing.clientId) {
    if (!buyerId) {
      throw createError({ statusCode: 403, message: 'Sign in before selecting an existing business' })
    }
    const [member] = await rows<{ id: string }>(
      `SELECT p.organization_id AS id FROM clients.client_profile p JOIN public.member m ON m.organization_id=p.organization_id WHERE m.user_id=$1 AND p.organization_id=$2 AND p.client_type=$3 AND p.archived_at IS NULL`,
      [buyerId, input.billing.clientId, input.billing.type]
    )
    if (!member) {
      throw createError({ statusCode: 403, message: 'Client membership required' })
    }
  }
  const planningIntegration = planningOrderIntegration()
  const requestedProduct = await getProduct(store.organization_id, input.productId)
  if (requestedProduct.planning?.enabled && !planningIntegration) {
    throw createError({ statusCode: 503, message: 'Install planning before purchasing this service' })
  }
  if (planningIntegration && (requestedProduct.planning?.enabled || input.holdToken)) {
    await planningIntegration.prepareCheckout(event, input)
  }
  const marketingReady = input.checkoutForm ? await checkoutMarketingReady(store.organization_id) : false
  const fingerprint = hash(JSON.stringify({ ...input, buyerId }))
  const order = await transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`checkout:${input.requestId}`])
    const [existing] = await rows<Order & { request_hash: string }>(
      'SELECT * FROM products.orders WHERE request_id=$1',
      [input.requestId],
      tx
    )
    if (existing) {
      if (existing.request_hash !== fingerprint) {
        throw createError({ statusCode: 409, message: 'Checkout request has changed; start a new purchase' })
      }
      existing.lines = await rows(
        'SELECT * FROM products.order_line WHERE order_id=$1 ORDER BY position',
        [existing.id],
        tx
      )
      return existing
    }
    const [currentStore] = await rows<Store>('SELECT * FROM products.store WHERE id=true FOR SHARE', [], tx)
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`product:${input.productId}`])
    const regularProduct = await getProduct(store.organization_id, input.productId, false, tx)
    const product = effectivePricing(regularProduct, new Date())
    if (product.type === 'subscription' || product.status !== 'published') {
      throw createError({ statusCode: 404, message: 'Product is not available' })
    }
    if (!hasRequiredPrices(regularProduct, currentStore!.currencies)) {
      throw createError({ statusCode: 409, message: 'Product pricing is incomplete' })
    }
    const price = product.prices.find((p) => p.id === input.priceId)
    if (!price || (!product.isFree && !currentStore!.currencies.includes(price.currency))) {
      throw createError({ statusCode: 409, message: 'Price has changed; refresh the product' })
    }
    const method = input.paymentMethod || (currentStore!.online_payment !== false ? 'online' : 'invoice')
    if (
      price.amount > 0 &&
      ((method === 'online' && currentStore!.online_payment === false) ||
        (method === 'invoice' && !currentStore!.invoice_payment))
    ) {
      throw createError({ statusCode: 409, message: 'This payment method is not available' })
    }
    if (price.amount > 0 && method === 'invoice' && price.taxBehavior !== 'inclusive') {
      throw createError({ statusCode: 409, message: 'Pay later requires a tax-inclusive price' })
    }
    const id = randomUUID(),
      title = selectCopy(product, input.locale, store.default_locale).title
    const snapshot = {
      billing: input.billing,
      locale: input.locale,
      returnUrl: input.returnUrl,
      paymentMethod:
        price.amount === 0
          ? undefined
          : input.paymentMethod || (currentStore!.online_payment !== false ? 'online' : 'invoice'),
      storeMode: currentStore!.mode
    }
    const activeOffer = regularProduct.offers?.find((offer) => offer.prices.some((p) => p.id === price.id))
    const lineSnapshot = { product: { ...product, isFree: price.amount === 0 }, title, price }
    const [created] = await rows<Order>(
      `INSERT INTO products.orders(id,store_id,request_id,request_hash,buyer_id,email,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, store.organization_id, input.requestId, fingerprint, buyerId, input.billing.email, snapshot],
      tx
    )
    const [line] = await rows<OrderLine>(
      `INSERT INTO products.order_line(id,order_id,position,product_id,price_id,quantity,snapshot,unit_amount) VALUES($1,$2,0,$3,$4,1,$5,$6) RETURNING *`,
      [randomUUID(), id, product.id, price.id, lineSnapshot, price.amount],
      tx
    )
    created!.lines = [line!]
    if (activeOffer?.maxPurchases != null && price.amount > 0 && method !== 'invoice') {
      created!.snapshot.offerCheckoutExpiresAt = new Date(Date.now() + 30 * 60000).toISOString()
    }
    if (product.planning?.enabled || input.holdToken) {
      if (!planningIntegration || !input.holdToken) {
        throw createError({ statusCode: 409, message: 'Choose an appointment before checkout' })
      }
      await planningIntegration.bind(event, tx, created!, input.holdToken)
    }
    if (!created!.snapshot.planningChangeAppointmentId) {
      const locale = currentStore!.languages.includes(input.locale) ? input.locale : currentStore!.default_locale
      const form = await resolveCheckoutForm(
        store.organization_id,
        regularProduct,
        locale,
        price.offer?.id,
        tx,
        marketingReady
      )
      const response = captureCheckoutForm(form, input.checkoutForm)
      if (response) {
        created!.snapshot.checkoutForm = response
        await tx.query("UPDATE products.orders SET snapshot=jsonb_set(snapshot,'{checkoutForm}',$2) WHERE id=$1", [
          id,
          JSON.stringify(response)
        ])
      }
    }
    if (created!.snapshot.planningChangeAppointmentId) {
      delete created!.snapshot.offerCheckoutExpiresAt
    }
    if (activeOffer?.purchaseLimitStartedAt && !created!.snapshot.planningChangeAppointmentId) {
      const expiresAt = created!.snapshot.offerCheckoutExpiresAt || null
      const deadline =
        expiresAt && created!.snapshot.planningExpiresAt
          ? new Date(Math.min(Date.parse(expiresAt), Date.parse(created!.snapshot.planningExpiresAt))).toISOString()
          : expiresAt
      if (deadline) {
        created!.snapshot.offerCheckoutExpiresAt = deadline
        await tx.query('UPDATE products.orders SET snapshot=$2 WHERE id=$1', [id, created!.snapshot])
      }
      await tx.query('INSERT INTO products.offer_purchase(offer_id,order_id,mode,expires_at) VALUES($1,$2,$3,$4)', [
        activeOffer.id,
        id,
        currentStore!.mode,
        deadline
      ])
    }
    if (
      activeOffer?.purchaseLimitStartedAt &&
      !created!.snapshot.planningChangeAppointmentId &&
      (price.amount === 0 || method === 'invoice')
    ) {
      await acceptImmediateOrder(
        tx,
        created!,
        method === 'invoice' && price.amount > 0,
        currentStore!.mode === 'sandbox' && developmentSandboxEffectsEnabled()
      )
    }
    return created!
  })
  const primaryLine = order.lines[0]!
  const deferred = order.snapshot.paymentMethod === 'invoice'
  if (deferred || (primaryLine.snapshot.product.isFree && primaryLine.snapshot.price.amount === 0)) {
    const processSandboxEffects = store.mode === 'sandbox' && developmentSandboxEffectsEnabled()
    await transaction((tx) => acceptImmediateOrder(tx, order, deferred, processSandboxEffects))
    if (store.mode === 'live' || processSandboxEffects) {
      try {
        await processOrder(order.id)
      } catch {
        // Payment success is independent from retryable post-payment processing.
        // processOrder persists the error for the administrator.
      }
    }
    if (store.mode === 'sandbox' && !processSandboxEffects && order.snapshot.planningReservationId) {
      const current = await getOrder(order.id)
      await planningIntegration!.prepareOrder(current!)
      await transaction((tx) => planningIntegration!.confirm(tx, current!))
    }
    return {
      url: order.snapshot.planningChangeAppointmentId
        ? `${baseUrl()}/appointments/${order.snapshot.planningChangeAppointmentId}?payment=success`
        : `${baseUrl()}${checkoutReturnPath({
            slug: primaryLine.snapshot.product.slug,
            locale: order.snapshot.locale,
            currency: primaryLine.snapshot.price.currency,
            outcome: 'success',
            returnUrl: order.snapshot.returnUrl,
            bookingReference: order.booking_reference,
            downloadToken: await orderDownloadToken(order.id)
          })}`
    }
  }
  if (order.status !== 'pending') {
    throw createError({ statusCode: 409, message: 'This checkout is already completed or expired' })
  }
  if (order.snapshot.offerCheckoutExpiresAt && Date.parse(order.snapshot.offerCheckoutExpiresAt) <= Date.now()) {
    throw createError({ statusCode: 409, message: 'Offer reservation expired; refresh the product' })
  }
  if (order.snapshot.storeMode === 'sandbox' || (!order.snapshot.storeMode && store.mode === 'sandbox')) {
    const checkoutId = `sandbox:${order.id}`
    await rows('UPDATE products.orders SET checkout_id=$2 WHERE id=$1', [order.id, checkoutId])
    return { url: `${baseUrl()}/store/sandbox-checkout/${order.id}` }
  }
  const checkout = order.snapshot.offerCheckoutExpiresAt
    ? await ensureOfferCheckout(order.id)
    : await stripeProvider.checkout(order)
  const saved = await rows<{ id: string }>(
    "UPDATE products.orders SET checkout_id=$2 WHERE id=$1 AND status='pending' RETURNING id",
    [order.id, checkout.id]
  )
  if (
    order.snapshot.planningReservationId &&
    (!saved.length || Date.parse(order.snapshot.planningExpiresAt!) <= Date.now())
  ) {
    await stripeProvider.expireCheckout(checkout.id)
    throw createError({ statusCode: 409, message: 'Reservation expired; choose another slot' })
  }
  return { url: checkout.url }
}
/** Serialize session creation/recovery with expiry; stable provider idempotency preserves the original quote. */
async function ensureOfferCheckout(id: string, recovering = false) {
  return transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`offer-checkout:${id}`])
    const order = await getOrder(id, tx)
    if (!order || order.status !== 'pending') {
      throw createError({ statusCode: 409, message: 'This checkout is already completed or expired' })
    }
    if (!recovering && Date.parse(order.snapshot.offerCheckoutExpiresAt!) <= Date.now()) {
      throw createError({ statusCode: 409, message: 'Offer reservation expired; refresh the product' })
    }
    if (order.checkout_id) {
      return stripeProvider.lookupCheckout(order.checkout_id)
    }
    // Stripe only guarantees retention of creation idempotency keys for 24 hours.
    // An unresolved, older request must retain its place rather than create a second session.
    if (Date.now() - Date.parse(order.created_at) >= 23 * 60 * 60000) {
      throw new Error(`Offer checkout ${id} requires payment reconciliation before releasing its place`)
    }
    const checkout = await stripeProvider.checkout(order)
    const saved = await tx.query(
      "UPDATE products.orders SET checkout_id=$2 WHERE id=$1 AND status='pending' RETURNING id",
      [id, checkout.id]
    )
    if (!saved.rowCount) {
      await stripeProvider.expireCheckout(checkout.id)
      throw createError({ statusCode: 409, message: 'This checkout is no longer pending' })
    }
    return checkout
  })
}

export async function closeOfferCheckout(id: string) {
  const order = await getOrder(id)
  if (!order || order.status !== 'pending') {
    return
  }
  if (order.snapshot.storeMode === 'sandbox') {
    await rows("UPDATE products.orders SET status='expired',error=NULL WHERE id=$1 AND status='pending'", [id])
    return
  }
  const checkout = await ensureOfferCheckout(id, true)
  await stripeProvider.expireCheckout(checkout.id)
  await reconcileCheckout(checkout.id)
}

/** Never free a place based solely on elapsed time: a payment can win the expiry race. */
export async function reconcileOfferReservations(paymentsConfigured: boolean) {
  const overdue = await rows<{ order_id: string; mode: 'live' | 'sandbox' }>(
    `SELECT u.order_id,u.mode FROM products.offer_purchase u JOIN products.orders o ON o.id=u.order_id
     WHERE u.state='reserved' AND u.expires_at<=now() AND o.status='pending'
     ORDER BY o.updated_at,u.expires_at LIMIT 20`
  )
  let failed = 0
  for (const entry of overdue) {
    try {
      if (entry.mode === 'sandbox' || paymentsConfigured) {
        await closeOfferCheckout(entry.order_id)
      }
    } catch (error) {
      // Keep uncertain/in-flight payments reserved and retry; never oversell on provider failure.
      failed++
      await rows('UPDATE products.orders SET error=$2 WHERE id=$1', [
        entry.order_id,
        error instanceof Error ? error.message : 'Offer checkout reconciliation failed'
      ])
    } finally {
      await rows('UPDATE products.orders SET updated_at=now() WHERE id=$1', [entry.order_id])
    }
  }
  return { failed }
}
export { hasPurchaseAccess as hasAccess } from '../../shared/access'
export async function claimPurchases(event: H3Event) {
  const session = await requireSession(event)
  if (!session.user.emailVerified || !session.user.email) {
    throw createError({ statusCode: 403, message: 'Verify your email before accessing purchases' })
  }
  await rows(
    `UPDATE products.orders o SET buyer_id=$1
     WHERE o.buyer_id IS NULL AND o.status IN ('paid','accepted') AND (
       lower(o.email)=lower($2)
       OR EXISTS (
         SELECT 1 FROM public.member m
         WHERE m.user_id=$1 AND m.organization_id=o.client_id
       )
     )`,
    [session.user.id, session.user.email]
  )
  return session.user.id
}
export async function processOrder(id: string) {
  const store = await getStore()
  try {
    const current = await getOrder(id)
    if (current && ['paid', 'accepted'].includes(current.status) && current.snapshot.planningReservationId) {
      if (!planningOrderIntegration()) {
        throw new Error('Planning package required to process this appointment')
      }
      await planningOrderIntegration()!.prepareOrder(current)
    }
    await transaction(async (tx) => {
      const pending = await getOrder(id, tx)
      if (pending && ['paid', 'accepted'].includes(pending.status) && pending.snapshot.planningReservationId) {
        await planningOrderIntegration()!.confirm(tx, pending)
      }
      await tx.query('SELECT id FROM products.orders WHERE id=$1 FOR UPDATE', [id])
      const order = await getOrder(id, tx)
      if (!order || !['paid', 'accepted'].includes(order.status)) {
        return
      }
      if (!order.client_id) {
        const linked = await provisionPurchaseClient(
          tx,
          order.snapshot.billing,
          order.buyer_id,
          store.actor_id,
          order.snapshot.locale
        )
        order.client_id = linked.clientId
        order.invitation_id = linked.invitationId
        await tx.query('UPDATE products.orders SET client_id=$2,invitation_id=$3 WHERE id=$1', [
          id,
          order.client_id,
          order.invitation_id
        ])
      }
      if (!order.invoice_id && order.total !== 0) {
        order.invoice_id = await orderIntegration().invoice(tx, order, store.actor_id)
        await tx.query('UPDATE products.orders SET invoice_id=$2 WHERE id=$1', [id, order.invoice_id])
      }
      if (order.snapshot.paymentMethod !== 'invoice') {
        await orderIntegration().refund(tx, order, store.actor_id)
      }
      if (order.processing !== 'complete') {
        await runOrderFulfillmentHooks(tx, order)
      }
      await tx.query("UPDATE products.orders SET processing='complete',error=NULL WHERE id=$1", [id])
    })
    await notifyOrder(id)
  } catch (error) {
    await rows("UPDATE products.orders SET processing='failed',error=$2 WHERE id=$1", [
      id,
      error instanceof Error ? error.message : 'Processing failed'
    ])
    throw error
  }
}
export async function notifyOrder(id: string) {
  const order = await getOrder(id)
  if (!order || !['paid', 'accepted'].includes(order.status)) {
    return
  }
  const store = await getStore()
  if (order.invitation_id) {
    const [invitation] = await rows<{
      id: string
      email: string
      firstName: string | null
      recipientName: string
    }>(
      `SELECT i.id,i.email,p.first_name AS "firstName",o.name AS "recipientName"
       FROM public.invitation i
       JOIN public.organization o ON o.id=i.organization_id
       LEFT JOIN clients.client_profile p ON p.organization_id=i.organization_id
       WHERE i.id=$1 AND i.status='pending'`,
      [order.invitation_id]
    )
    if (invitation) {
      const invitationLink = `${baseUrl()}/signup?invitationId=${encodeURIComponent(invitation.id)}`
      await sendEmail({
        to: invitation.email,
        locale: order.snapshot.locale,
        ...getPersonalAccountInvitationEmailContent({
          recipientName: invitation.firstName || invitation.recipientName,
          invitationLink
        }),
        idempotencyKey: `purchase-personal-account-invitation:v2:${invitation.id}`
      })
    }
  }
  const url = order.invitation_id
    ? `${baseUrl()}/signup?invitationId=${encodeURIComponent(order.invitation_id)}`
    : `${baseUrl()}/purchases`
  // Invoice delivery persists its own claim, and the purchase email uses a
  // provider idempotency key. Do not hold an order transaction over PDF and
  // external email work.
  if (order.snapshot.paymentMethod !== 'invoice') {
    await orderIntegration().notify(order, store.actor_id)
  }
  if (order.notified) {
    return
  }
  await notifyStoreOwners(order, store)
  if (
    order.snapshot.planningReservationId ||
    order.snapshot.planningFailure ||
    order.snapshot.planningChangeAppointmentId
  ) {
    await rows('UPDATE products.orders SET notified=true,error=NULL WHERE id=$1', [id])
    return
  }
  const primaryLine = order.lines[0]!
  await sendPortalEmail({
    moduleId: 'products',
    definition: purchaseConfirmationEmail,
    locale: order.snapshot.locale,
    to: order.email,
    values: {
      recipient_name: emailRecipientName({
        firstName: order.snapshot.billing.firstName,
        displayName: order.snapshot.billing.name,
        email: order.email
      }),
      product: order.lines.map((line) => line.snapshot.title).join(', '),
      bookingReference: order.booking_reference,
      orderUrl: `${baseUrl()}${publicOrderPath(await orderDownloadToken(order.id))}`,
      url,
      instructions: [
        primaryLine.snapshot.product.nextSteps[order.snapshot.locale],
        order.snapshot.paymentMethod === 'invoice'
          ? order.snapshot.locale === 'nl'
            ? 'Je bestelling is bevestigd. Je ontvangt de factuur later apart.'
            : 'Your order is confirmed. Your invoice will follow separately.'
          : ''
      ]
        .filter(Boolean)
        .join('\n\n'),
      downloads: downloadLinksMarkdown([
        ...(await purchaseDownloads(order, await orderDownloadToken(order.id))),
        ...purchaseLinks(order)
      ])
    },
    idempotencyKey: `purchase:${id}`,
    subjectPrefix: order.snapshot.storeMode === 'sandbox' ? '[TEST] ' : undefined
  })
  await rows('UPDATE products.orders SET notified=true,error=NULL WHERE id=$1 AND notified=false', [id])
}
export async function reconcileCheckout(checkoutId: string, paymentCompletedAt?: string) {
  const checkout = await stripeProvider.lookupCheckout(checkoutId)
  const id = checkout.metadata?.orderId
  if (!id) {
    return
  }
  const order = await getOrder(id)
  if (!order || (order.checkout_id && order.checkout_id !== checkout.id)) {
    return
  }
  if (
    checkout.currency?.toUpperCase() !== order.lines[0]?.snapshot.price.currency ||
    checkout.client_reference_id !== id
  ) {
    throw new Error('Checkout identity mismatch')
  }
  if (checkout.payment_status === 'paid') {
    const total = checkout.amount_total!,
      tax = checkout.total_details?.amount_tax || 0
    const checkoutLines = checkout.line_items?.data ?? []
    if (
      checkoutLines.length !== order.lines.length ||
      checkoutLines.some(
        (line, index) =>
          line.quantity !== order.lines[index]!.quantity || line.price?.unit_amount !== order.lines[index]!.unit_amount
      )
    ) {
      throw new Error('Checkout price mismatch')
    }
    const paymentId =
      typeof checkout.payment_intent === 'string' ? checkout.payment_intent : checkout.payment_intent?.id
    if (!paymentId) {
      throw new Error('Paid checkout has no payment reference')
    }
    const paymentState = await stripeProvider.lookupPayment(paymentId)
    if (order.snapshot.planningReservationId && !order.snapshot.paymentCompletedAt) {
      order.snapshot.paymentCompletedAt =
        paymentCompletedAt || (await stripeProvider.paymentCompletedAt(paymentId, order.created_at))
    }
    await transaction(async (tx) => {
      await tx.query('SELECT id FROM products.orders WHERE id=$1 FOR UPDATE', [id])
      if (order.snapshot.planningReservationId) {
        await tx.query('UPDATE products.orders SET snapshot=$2 WHERE id=$1', [id, order.snapshot])
      }
      const address = checkout.customer_details?.address
      if (address && !order.invoice_id) {
        order.snapshot.billing.address = [
          address.line1,
          address.line2,
          address.postal_code,
          address.city,
          address.state,
          address.country
        ]
          .filter(Boolean)
          .join(', ')
        order.snapshot.billing.country = address.country || order.snapshot.billing.country
        order.snapshot.billing.vatNumber = checkout.customer_details?.tax_ids?.[0]?.value || ''
        await tx.query('UPDATE products.orders SET snapshot=$2 WHERE id=$1 AND invoice_id IS NULL', [
          id,
          order.snapshot
        ])
      }
      await tx.query(
        `UPDATE products.orders SET status='paid',checkout_id=$2,payment_id=$3,total=$4,net=$5,tax=$6,tax_details=$7,refunded=GREATEST(refunded,$8),disputed=$9,updated_at=now() WHERE id=$1`,
        [
          id,
          checkout.id,
          paymentId,
          total,
          total - tax,
          tax,
          JSON.stringify({
            taxes: checkoutLines.flatMap((line) => line.taxes || []),
            taxIds: checkout.customer_details?.tax_ids || [],
            address: checkout.customer_details?.address,
            taxExempt: checkout.customer_details?.tax_exempt
          }),
          paymentState.refunded,
          paymentState.disputed
        ]
      )
      for (const [index, line] of checkoutLines.entries()) {
        const lineTax = (line.taxes || []).reduce((sum, item) => sum + (item.amount || 0), 0)
        const lineTotal = line.amount_total
        await tx.query(
          'UPDATE products.order_line SET total=$2,net=$3,tax=$4,tax_details=$5,refunded=GREATEST(refunded,$6) WHERE id=$1',
          [
            order.lines[index]!.id,
            lineTotal,
            lineTotal - lineTax,
            lineTax,
            JSON.stringify({ taxes: line.taxes || [] }),
            order.lines.length === 1 ? paymentState.refunded : order.lines[index]!.refunded
          ]
        )
      }
    })
    await processOrder(id)
  } else if (checkout.status === 'expired') {
    await rows("UPDATE products.orders SET status='expired',error=NULL WHERE id=$1 AND status='pending'", [id])
  }
  return id
}
