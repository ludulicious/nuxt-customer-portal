import { defaultMediaVariantPresets, type MediaVariantPreset } from '../../../shared/media-variants'
import type { OrderPageOverride } from '../../../shared/page-texts'
import type { ThankYouOverride } from '../../../shared/thank-you'
import {
  foreignKey,
  primaryKey,
  pgSchema,
  text,
  boolean,
  integer,
  bigint,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
  check
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { organization, user } from '@nuxt-customer-portal/core/schema'
import type { ProductData, OrderSnapshot, OrderLineSnapshot, CheckoutAppearance } from '../../../shared/types'

const schema = pgSchema('products')
export const subscriptionNoticeLog = schema.table('subscription_notice', {
  id: text('id').primaryKey(),
  subscriptionId: text('subscription_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
})
export const subscriptionInvoice = schema.table('subscription_invoice', {
  id: text('id').primaryKey(),
  subscriptionId: text('subscription_id').notNull(),
  remote: text('remote').notNull(),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull()
})
export const subscription = schema.table(
  'subscription',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id),
    mode: text('mode').notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    billingError: text('billing_error'),
    family: text('family').notNull(),
    revision: integer('revision').notNull(),
    data: jsonb('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [uniqueIndex('subscription_scope').on(t.organizationId, t.mode, t.family)]
)
export const subscriptionEvent = schema.table(
  'subscription_event',
  {
    id: text('id').primaryKey(),
    subscriptionId: text('subscription_id')
      .notNull()
      .references(() => subscription.id),
    revision: integer('revision').notNull(),
    actor: jsonb('actor').notNull(),
    reason: text('reason').notNull(),
    previous: jsonb('previous'),
    currentState: jsonb('current_state').notNull(),
    pending: text('pending').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [uniqueIndex('subscription_revision').on(t.subscriptionId, t.revision)]
)
const stamp = (name: string) => timestamp(name, { withTimezone: true }).defaultNow().notNull()
export const store = schema.table('store', {
  id: boolean('id').primaryKey().default(true),
  organizationId: text('organization_id')
    .notNull()
    .references(() => organization.id),
  actorId: text('actor_id')
    .notNull()
    .references(() => user.id),
  onlinePayment: boolean('online_payment').default(true).notNull(),
  invoicePayment: boolean('invoice_payment').default(false).notNull(),
  enabled: boolean('enabled').default(false).notNull(),
  mode: text('mode').$type<'sandbox' | 'live'>().default('sandbox').notNull(),
  defaultLocale: text('default_locale').default('en').notNull(),
  languages: text('languages')
    .array()
    .notNull()
    .default(sql`ARRAY['en','nl']::text[]`),
  markdownStyle: jsonb('markdown_style').notNull().default({}),
  checkoutAppearance: jsonb('checkout_appearance')
    .$type<CheckoutAppearance>()
    .notNull()
    .default({} as CheckoutAppearance),
  currencyTaxBehavior: jsonb('currency_tax_behavior')
    .$type<Record<string, 'inclusive' | 'exclusive'>>()
    .notNull()
    .default({}),
  currencies: text('currencies')
    .array()
    .notNull()
    .default(sql`ARRAY['EUR']::text[]`),
  storageProvider: text('storage_provider').default('s3').notNull(),
  storageEndpoint: text('storage_endpoint'),
  storageRegion: text('storage_region'),
  storageBucket: text('storage_bucket'),
  storageAccessKeyId: text('storage_access_key_id'),
  storageSecretAccessKey: text('storage_secret_access_key'),
  storagePathStyle: boolean('storage_path_style').default(false).notNull(),
  storageTestedAt: timestamp('storage_tested_at', { withTimezone: true }),
  stripeSecretKey: text('stripe_secret_key'),
  stripeWebhookSecret: text('stripe_webhook_secret'),
  stripeTestedAt: timestamp('stripe_tested_at', { withTimezone: true }),
  mediaVariants: jsonb('media_variants').$type<MediaVariantPreset[]>().notNull().default(defaultMediaVariantPresets()),
  mediaVariantsRevision: integer('media_variants_revision').notNull().default(1),
  imagePolicy: jsonb('image_policy')
    .$type<{
      thumbnail: { width: number; height: number }
      gallery: { width: number; height: number }
      detail: { width: number; height: number }
    }>()
    .notNull()
    .default({
      thumbnail: { width: 400, height: 400 },
      gallery: { width: 800, height: 1000 },
      detail: { width: 1200, height: 900 }
    })
})
export const checkoutForm = schema.table(
  'checkout_form',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    name: text('name').notNull(),
    definition: jsonb('definition').notNull(),
    revision: integer('revision').notNull().default(1),
    archived: boolean('archived').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('checkout_form_store_name').on(t.storeId, sql`lower(${t.name})`),
    uniqueIndex('checkout_form_store_id').on(t.storeId, t.id)
  ]
)
export const product = schema.table(
  'product',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    categoryId: text('category_id'),
    checkoutFormId: text('checkout_form_id'),
    slug: text('slug').notNull(),
    data: jsonb('data').$type<ProductData>().notNull(),
    createdAt: stamp('created_at'),
    updatedAt: stamp('updated_at')
  },
  (t) => [
    uniqueIndex('product_store_slug').on(t.storeId, t.slug),
    index('product_category_id').on(t.categoryId),
    index('product_checkout_form_idx').on(t.checkoutFormId),
    foreignKey({
      name: 'product_checkout_form_fk',
      columns: [t.storeId, t.checkoutFormId],
      foreignColumns: [checkoutForm.storeId, checkoutForm.id]
    }),
    foreignKey({
      name: 'product_category_fk',
      columns: [t.storeId, t.categoryId],
      foreignColumns: [category.storeId, category.id]
    }).onDelete('restrict')
  ]
)
export const offer = schema.table(
  'offer',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    enabled: boolean('enabled').default(true).notNull(),
    archived: boolean('archived').default(false).notNull(),
    maxPurchases: integer('max_purchases'),
    purchaseLimitStartedAt: timestamp('purchase_limit_started_at', { withTimezone: true }),
    checkoutFormMode: text('checkout_form_mode').notNull().default('inherit'),
    checkoutFormId: text('checkout_form_id').references(() => checkoutForm.id),
    isFree: boolean('is_free').default(false).notNull()
  },
  (t) => [
    index('offer_product').on(t.productId),
    index('offer_checkout_form_idx').on(t.checkoutFormId),
    check('offer_max_purchases_valid', sql`${t.maxPurchases} > 0`),
    check('offer_period_valid', sql`${t.startsAt} < ${t.endsAt}`),
    check(
      'offer_checkout_form_mode_check',
      sql`(${t.checkoutFormMode} IN ('inherit', 'none') AND ${t.checkoutFormId} IS NULL) OR (${t.checkoutFormMode} = 'replace' AND ${t.checkoutFormId} IS NOT NULL)`
    )
  ]
)
export const price = schema.table(
  'price',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id),
    offerId: text('offer_id').references(() => offer.id),
    currency: text('currency').notNull(),
    amount: integer('amount').notNull(),
    taxBehavior: text('tax_behavior').notNull(),
    active: boolean('active').default(true).notNull()
  },
  (t) => [
    uniqueIndex('price_active_currency')
      .on(t.productId, t.currency)
      .where(sql`${t.active} AND ${t.offerId} IS NULL`),
    uniqueIndex('price_active_offer_currency')
      .on(t.offerId, t.currency)
      .where(sql`${t.active} AND ${t.offerId} IS NOT NULL`)
  ]
)
export const asset = schema.table(
  'asset',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id').references(() => organization.id),
    productId: text('product_id').references(() => product.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contentType: text('content_type').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    visibility: text('visibility').notNull(),
    objectKey: text('object_key').notNull().unique(),
    ready: boolean('ready').default(false).notNull(),
    status: text('status').default('uploading').notNull(),
    width: integer('width'),
    height: integer('height'),
    failureReason: text('failure_reason'),
    imagePurpose: text('image_purpose').$type<'thumbnail' | 'gallery' | 'detail'>(),
    mediaId: text('media_id').references(() => media.id, { onDelete: 'cascade' }),
    mediaVariant: text('media_variant'),
    sourceObjectKey: text('source_object_key'),
    createdAt: stamp('created_at')
  },
  (t) => [
    check(
      'asset_file_owner',
      sql`(${t.productId} IS NOT NULL AND ${t.storeId} IS NULL) OR (${t.productId} IS NULL AND ${t.storeId} IS NOT NULL AND ${t.visibility}='private')`
    ),
    index('standalone_downloads_by_store')
      .on(t.storeId, t.name, t.id)
      .where(sql`${t.storeId} IS NOT NULL AND ${t.ready}`),
    uniqueIndex('asset_media_placement_unique')
      .on(t.productId, t.mediaId, t.imagePurpose, t.mediaVariant)
      .where(sql`${t.mediaId} IS NOT NULL`),
    index('asset_media_id_idx')
      .on(t.mediaId)
      .where(sql`${t.mediaId} IS NOT NULL`),
    check(
      'asset_media_link_check',
      sql`(${t.mediaId} IS NULL AND ${t.mediaVariant} IS NULL) OR (${t.mediaId} IS NOT NULL AND ${t.mediaVariant} IS NOT NULL AND ${t.visibility}='public' AND ${t.imagePurpose} IS NOT NULL)`
    )
  ]
)
export const orders = schema.table(
  'orders',
  {
    id: text('id').primaryKey(),
    downloadToken: text('download_token')
      .notNull()
      .unique()
      .default(sql`replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')`),
    bookingReference: text('booking_reference')
      .notNull()
      .default(sql`'BK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))`),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    cartId: text('cart_id').unique(),
    requestId: text('request_id').notNull().unique(),
    requestHash: text('request_hash').notNull(),
    buyerId: text('buyer_id').references(() => user.id),
    clientId: text('client_id').references(() => organization.id),
    email: text('email').notNull(),
    snapshot: jsonb('snapshot').$type<OrderSnapshot>().notNull(),
    status: text('status').notNull().default('pending'),
    checkoutId: text('checkout_id').unique(),
    paymentId: text('payment_id').unique(),
    total: integer('total'),
    net: integer('net'),
    tax: integer('tax'),
    taxDetails: jsonb('tax_details'),
    refunded: integer('refunded').default(0).notNull(),
    disputed: boolean('disputed').default(false).notNull(),
    invoiceId: text('invoice_id'),
    invitationId: text('invitation_id'),
    notified: boolean('notified').default(false).notNull(),
    processing: text('processing').default('pending').notNull(),
    error: text('error'),
    createdAt: stamp('created_at'),
    updatedAt: stamp('updated_at')
  },
  (t) => [
    index('orders_buyer').on(t.buyerId),
    uniqueIndex('orders_booking_reference').on(t.bookingReference),
    index('orders_email').on(t.email),
    index('orders_store').on(t.storeId, t.createdAt),
    index('checkout_consent_order_idx')
      .on(t.storeId, t.createdAt, t.id)
      .where(
        sql`${t.status} IN ('paid','accepted') AND ${t.snapshot}->>'storeMode'='live' AND ${t.snapshot}->'checkoutForm' ? 'consent'`
      ),
    index('checkout_customer_email_idx')
      .on(t.storeId, t.email)
      .where(sql`${t.status} IN ('paid','accepted') AND ${t.total}>0 AND ${t.snapshot}->>'storeMode'='live'`),
    foreignKey({ name: 'orders_cart_fk', columns: [t.cartId], foreignColumns: [cart.id] }).onDelete('restrict')
  ]
)
export const offerPurchase = schema.table(
  'offer_purchase',
  {
    offerId: text('offer_id')
      .notNull()
      .references(() => offer.id),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id),
    mode: text('mode').$type<'sandbox' | 'live'>().notNull(),
    state: text('state').$type<'reserved' | 'consumed' | 'released'>().notNull().default('reserved'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    consumedAt: timestamp('consumed_at', { withTimezone: true })
  },
  (t) => [
    primaryKey({ columns: [t.offerId, t.orderId] }),
    index('offer_purchase_usage').on(t.offerId, t.mode, t.state),
    index('offer_purchase_expiry')
      .on(t.expiresAt)
      .where(sql`${t.state}='reserved'`),
    check('offer_purchase_mode_valid', sql`${t.mode} IN ('sandbox','live')`),
    check('offer_purchase_state_valid', sql`${t.state} IN ('reserved','consumed','released')`)
  ]
)
export const orderLine = schema.table(
  'order_line',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    productId: text('product_id')
      .notNull()
      .references(() => product.id),
    priceId: text('price_id')
      .notNull()
      .references(() => price.id),
    quantity: integer('quantity').notNull(),
    snapshot: jsonb('snapshot').$type<OrderLineSnapshot>().notNull(),
    unitAmount: integer('unit_amount').notNull(),
    total: integer('total'),
    net: integer('net'),
    tax: integer('tax'),
    taxDetails: jsonb('tax_details'),
    refunded: integer('refunded').default(0).notNull(),
    fulfilled: boolean('fulfilled').default(false).notNull(),
    createdAt: stamp('created_at')
  },
  (t) => [
    uniqueIndex('order_line_position').on(t.orderId, t.position),
    index('order_line_product').on(t.productId),
    check('order_line_position_nonnegative', sql`${t.position} >= 0`),
    check('order_line_quantity_positive', sql`${t.quantity} > 0`),
    check('order_line_unit_amount_nonnegative', sql`${t.unitAmount} >= 0`),
    check('order_line_refunded_nonnegative', sql`${t.refunded} >= 0`)
  ]
)
export const cart = schema.table(
  'cart',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    buyerId: text('buyer_id').references(() => user.id),
    tokenHash: text('token_hash').notNull().unique(),
    status: text('status').notNull().default('active'),
    locale: text('locale').notNull(),
    currency: text('currency').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: stamp('created_at'),
    updatedAt: stamp('updated_at')
  },
  (t) => [
    index('cart_store_status').on(t.storeId, t.status),
    index('cart_buyer').on(t.buyerId),
    check('cart_status_valid', sql`${t.status} IN ('active','converted','expired')`),
    check('cart_locale_valid', sql`${t.locale} IN ('en','nl')`)
  ]
)
export const cartLine = schema.table(
  'cart_line',
  {
    id: text('id').primaryKey(),
    cartId: text('cart_id')
      .notNull()
      .references(() => cart.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id),
    priceId: text('price_id')
      .notNull()
      .references(() => price.id),
    quantity: integer('quantity').notNull(),
    createdAt: stamp('created_at'),
    updatedAt: stamp('updated_at')
  },
  (t) => [
    uniqueIndex('cart_line_product_price').on(t.cartId, t.productId, t.priceId),
    check('cart_line_quantity_positive', sql`${t.quantity} > 0`)
  ]
)
export const webhook = schema.table('webhook', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  orderId: text('order_id'),
  createdAt: stamp('created_at'),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  error: text('error')
})
export const rateLimit = schema.table('rate_limit', {
  id: text('id').primaryKey(),
  window: bigint('bucket_minute', { mode: 'number' }).notNull(),
  count: integer('count').notNull()
})

export const category = schema.table(
  'category',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    name: text('name').notNull(),
    code: text('code').notNull(),
    content: jsonb('content').notNull()
  },
  (t) => [
    uniqueIndex('category_store_code').on(t.storeId, sql`lower(${t.code})`),
    uniqueIndex('category_store_id').on(t.storeId, t.id)
  ]
)

export const download = schema.table(
  'download',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    orderLineId: text('order_line_id')
      .notNull()
      .references(() => orderLine.id, { onDelete: 'cascade' }),
    assetId: text('asset_id').notNull(),
    source: text('source').$type<'public' | 'portal'>().notNull(),
    createdAt: stamp('created_at')
  },
  (t) => [
    index('download_order').on(t.orderId, t.createdAt),
    check('download_source_valid', sql`${t.source} IN ('public', 'portal')`)
  ]
)

export const thankYouText = schema.table(
  'thank_you_text',
  {
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    productSlug: text('product_slug').notNull().default(''),
    locale: text('locale').notNull(),
    variant: text('variant').notNull(),
    copy: jsonb('copy').$type<ThankYouOverride>().notNull().default({}),
    updatedAt: stamp('updated_at')
  },
  (table) => [
    primaryKey({ columns: [table.storeId, table.productSlug, table.locale, table.variant] }),
    check('thank_you_slug_length', sql`length(${table.productSlug}) <= 200`),
    check('thank_you_locale', sql`${table.locale} IN ('en','nl')`),
    check('thank_you_variant', sql`${table.variant} IN ('free','paid')`),
    check('thank_you_copy_object', sql`jsonb_typeof(${table.copy}) = 'object'`)
  ]
)

export const pageText = schema.table(
  'page_text',
  {
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    page: text('page').notNull(),
    productSlug: text('product_slug').notNull().default(''),
    locale: text('locale').notNull(),
    copy: jsonb('copy').$type<OrderPageOverride>().notNull().default({}),
    updatedAt: stamp('updated_at')
  },
  (table) => [
    primaryKey({ columns: [table.storeId, table.page, table.locale, table.productSlug] }),
    check('page_text_page', sql`${table.page} IN ('order-details')`),
    check('page_text_locale', sql`${table.locale} IN ('en','nl')`),
    check('page_text_copy_object', sql`jsonb_typeof(${table.copy}) = 'object'`)
  ]
)

export const mediaUpload = schema.table(
  'media_upload',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    committedMediaId: text('committed_media_id'),
    createdAt: stamp('created_at')
  },
  (t) => [index('media_upload_created').on(t.createdAt)]
)
export const mediaFile = schema.table(
  'media_file',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    uploadId: text('upload_id')
      .notNull()
      .references(() => mediaUpload.id, { onDelete: 'cascade' }),
    role: text('role').$type<'original' | 'image' | 'thumbnail' | 'variant' | 'rendition'>().notNull(),
    variantKey: text('variant_key'),
    name: text('name').notNull(),
    contentType: text('content_type').notNull(),
    size: bigint('size', { mode: 'number' }).notNull(),
    objectKey: text('object_key').notNull().unique(),
    width: integer('width'),
    height: integer('height'),
    ready: boolean('ready').default(false).notNull(),
    createdAt: stamp('created_at')
  },
  (t) => [
    uniqueIndex('media_file_upload_role_variant').on(t.uploadId, t.role, sql`COALESCE(${t.variantKey},'')`),
    uniqueIndex('media_file_store_id').on(t.storeId, t.id),
    index('media_file_upload').on(t.uploadId),
    check('media_file_role', sql`${t.role} IN ('original','image','thumbnail','variant','rendition')`),
    check('media_file_variant_key', sql`(${t.role} IN ('variant','rendition')) = (${t.variantKey} IS NOT NULL)`),
    check('media_file_type', sql`${t.contentType} IN ('image/jpeg','image/png','image/webp','image/gif')`),
    check('media_file_size', sql`${t.size} > 0 AND ${t.size} <= 10485760`)
  ]
)
export const media = schema.table(
  'media',
  {
    id: text('id').primaryKey(),
    storeId: text('store_id')
      .notNull()
      .references(() => organization.id),
    title: text('title').notNull(),
    alt: text('alt').notNull(),
    categories: text('categories')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    credit: text('credit').notNull().default(''),
    visible: boolean('visible').notNull().default(true),
    position: integer('position').notNull().default(0),
    revision: integer('revision').notNull().default(1),
    originalFileId: text('original_file_id').notNull(),
    imageFileId: text('image_file_id').notNull(),
    thumbnailFileId: text('thumbnail_file_id'),
    createdAt: stamp('created_at'),
    updatedAt: stamp('updated_at')
  },
  (t) => [
    index('media_store_order').on(t.storeId, t.position, t.id),
    uniqueIndex('media_store_id_unique').on(t.storeId, t.id),
    foreignKey({ columns: [t.storeId, t.originalFileId], foreignColumns: [mediaFile.storeId, mediaFile.id] }),
    foreignKey({ columns: [t.storeId, t.imageFileId], foreignColumns: [mediaFile.storeId, mediaFile.id] }),
    foreignKey({ columns: [t.storeId, t.thumbnailFileId], foreignColumns: [mediaFile.storeId, mediaFile.id] })
  ]
)

export const mediaVariant = schema.table(
  'media_variant',
  {
    storeId: text('store_id').notNull(),
    mediaId: text('media_id').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    mode: text('mode').$type<'automatic' | 'custom'>().notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    fileId: text('file_id').notNull(),
    sourceFileId: text('source_file_id').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.mediaId, t.key] }),
    foreignKey({ columns: [t.storeId, t.mediaId], foreignColumns: [media.storeId, media.id] }).onDelete('cascade'),
    foreignKey({ columns: [t.storeId, t.fileId], foreignColumns: [mediaFile.storeId, mediaFile.id] }),
    foreignKey({ columns: [t.storeId, t.sourceFileId], foreignColumns: [mediaFile.storeId, mediaFile.id] }),
    index('media_variant_file').on(t.fileId),
    index('media_variant_source').on(t.sourceFileId),
    check('media_variant_mode', sql`${t.mode} IN ('automatic','custom')`)
  ]
)
