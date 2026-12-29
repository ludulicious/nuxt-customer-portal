import type { CheckoutFormSnapshot, OfferCheckoutForm, PublicCheckoutForm } from './checkout-forms'
import type { PurchasedLink, PurchaseLink } from './links'
import type { ThankYouCopy } from './thank-you'
import type { ProductPlanning } from './planning'
import type { MarkdownStyle } from './markdown-style'
import type { CheckoutAppearance } from './checkout-appearance'

export type { CheckoutAppearance } from './checkout-appearance'

export type Locale = 'en' | 'nl'
export interface RightLabel {
  right: string
  label: string
}
export interface ProductCopy {
  rightLabels?: RightLabel[]
  title: string
  subtitle?: string
  buyButtonLabel?: string
  secondaryCta?: string
  summary: string
  description: string
}
export interface ProductData {
  requiresFulfillment?: boolean
  planning?: ProductPlanning
  visibility?: 'listed' | 'unlisted'
  isFree?: boolean
  slug: string
  type: 'digital' | 'service' | 'subscription'
  subscription?: import('./subscriptions').Plan
  status: 'draft' | 'published' | 'archived'
  content: Record<Locale, ProductCopy>
  taxCode: string
  nextSteps: Record<Locale, string>
  imageSelection?: 'ordered'
  imageIds: string[]
  thumbnailImageId: string | null
  galleryImageIds: string[]
  detailImageIds: string[]
  fileIds: string[]
  fileNames: Record<string, Record<Locale, string>>
  links?: PurchasedLink[]
  videoUrl: string
}
export interface Price {
  id: string
  currency: string
  amount: number
  taxBehavior: 'inclusive' | 'exclusive'
}
export interface ProductOffer {
  maxPurchases?: number | null
  purchaseLimitStartedAt?: string | null
  purchaseCount?: number
  reservedCount?: number
  remainingPurchases?: number | null
  usageMode?: 'sandbox' | 'live'
  checkoutForm?: OfferCheckoutForm
  id: string
  startsAt: string
  endsAt: string
  enabled: boolean
  archived: boolean
  isFree: boolean
  prices: Price[]
}
export interface CatalogPrice extends Price {
  originalAmount: number
  offer: Pick<ProductOffer, 'id' | 'startsAt' | 'endsAt'> | null
}
export interface Product extends ProductData {
  checkoutFormId?: string | null
  categoryId: string | null
  categoryName?: string
  categoryContent?: Record<Locale, { name: string; description: string }>
  id: string
  prices: Price[]
  updatedAt: string
  offers?: ProductOffer[]
}
export interface Asset {
  id: string
  product_id: string
  name: string
  content_type: string
  size: number
  visibility: 'public' | 'private'
  ready: boolean
  status: 'uploading' | 'processing' | 'ready' | 'failed'
  width: number | null
  height: number | null
  failure_reason?: string | null
  media_id?: string | null
  media_image_url?: string
  media_thumbnail_url?: string
  media_variant?: string | null
  alternative_text?: string | null
  image_purpose?: ImagePurpose | null
}
export type ImagePurpose = 'thumbnail' | 'gallery' | 'detail'
export interface ImageSize {
  width: number
  height: number
}
export interface ImagePolicy {
  thumbnail: ImageSize
  gallery: ImageSize
  detail: ImageSize
}
export interface StorageSettings {
  provider: 's3' | 'bunny'
  source: 'environment' | 'store' | 'missing'
  configured: boolean
  tested: boolean
  endpoint: string
  region: string
  bucket: string
  pathStyle: boolean
  accessKeySuffix: string
}
export interface StripeSettings {
  source: 'environment' | 'store' | 'missing'
  configured: boolean
  webhookConfigured: boolean
  tested: boolean
  secretKeySuffix: string
}
export interface Billing {
  type: 'person' | 'organization'
  firstName: string
  lastName: string
  name: string
  email: string
  company: string
  address: string
  country: string
  registrationNumber: string
  vatNumber: string
  clientId?: string
}
export interface OrderSnapshot {
  checkoutForm?: CheckoutFormSnapshot
  ownerNotificationUserIds?: string[]
  paymentMethod?: 'online' | 'invoice'
  acceptedAt?: string
  planningReservationId?: string
  offerCheckoutExpiresAt?: string
  planningExpiresAt?: string
  planningChangeAppointmentId?: string
  paymentCompletedAt?: string
  planningFailure?: string
  billing: Billing
  locale: Locale
  returnUrl?: string
  storeMode?: 'sandbox' | 'live'
}
export interface OrderLineSnapshot {
  product: ProductData
  title: string
  price: Price
}
export interface OrderLine {
  id: string
  order_id: string
  position: number
  product_id: string
  price_id: string
  quantity: number
  snapshot: OrderLineSnapshot
  unit_amount: number
  total: number | null
  net: number | null
  tax: number | null
  tax_details: unknown
  refunded: number
  fulfilled: boolean
  created_at: string
}
export interface Order {
  invoiceStatus?: string
  paymentStatus?: 'unpaid' | 'partial' | 'paid'
  paidAmount?: number
  outstandingAmount?: number
  id: string
  booking_reference: string
  store_id: string
  cart_id: string | null
  buyer_id: string | null
  client_id: string | null
  email: string
  snapshot: OrderSnapshot
  status: 'pending' | 'paid' | 'accepted' | 'failed' | 'expired'
  checkout_id: string | null
  payment_id: string | null
  total: number | null
  net: number | null
  tax: number | null
  refunded: number
  disputed: boolean
  invoice_id: string | null
  invitation_id: string | null
  notified: boolean
  error: string | null
  created_at: string
  updated_at: string
  tax_details: unknown
  processing: string
  lines: OrderLine[]
}
export interface Cart {
  id: string
  store_id: string
  buyer_id: string | null
  token_hash: string
  status: 'active' | 'converted' | 'expired'
  locale: Locale
  currency: string
  expires_at: string
  created_at: string
  updated_at: string
  lines: CartLine[]
}
export interface CartLine {
  id: string
  cart_id: string
  product_id: string
  price_id: string
  quantity: number
  created_at: string
  updated_at: string
}
export interface CatalogProduct {
  plans?: {
    family: string
    version: string
    amount: number
    currency: string
    interval: 'month' | 'year' | 'free'
    taxBehavior: 'inclusive' | 'exclusive'
    rights: string[]
    benefits: string[]
    trialDays: number
    requireCard: boolean
    renew: boolean
    changes: boolean
    available: boolean
    purchaseUrl: string
  }[]
  checkoutForm?: PublicCheckoutForm
  thankYou?: { free: ThankYouCopy; paid: ThankYouCopy }
  visibility?: 'listed' | 'unlisted'
  paymentMethods?: Array<'online' | 'invoice'>
  planningEnabled: boolean
  durationMinutes: number | null
  storeMode: 'sandbox' | 'live'
  markdownStyle: MarkdownStyle
  imagePolicy: ImagePolicy
  summaryHtml: string
  categoryId: string | null
  categoryDetails?: { code: string; name: string; description: string }
  isFree: boolean
  pricingComplete: boolean
  id: string
  slug: string
  type: string
  category: string
  title: string
  subtitle?: string
  buyButtonLabel: string
  secondaryCta: string
  summary: string
  nextSteps: string
  descriptionHtml: string
  images: string[]
  thumbnailImage: string | null
  detailImages: string[]
  videoUrl: string
  prices: CatalogPrice[]
  purchaseUrl: string
  locale: Locale
  checkoutAppearance: CheckoutAppearance
}
export interface Page<T> {
  items: T[]
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number }
}

export interface Purchase {
  requiresFulfillment?: boolean
  storeMode?: OrderSnapshot['storeMode']
  paymentStatus?: 'unpaid' | 'partial' | 'paid'
  outstandingAmount?: number
  id: string
  orderId: string
  bookingReference: string
  title: string
  locale: Locale
  type: ProductData['type']
  planningEnabled: boolean
  amount: number
  currency: string
  access: boolean
  refunded: number
  disputed: boolean
  fulfilled: boolean
  invoiceId: string | null
  nextSteps: string
  fileIds: string[]
  links?: PurchaseLink[]
  createdAt: string
}

export interface ProductCategory {
  code: string
  content: Record<Locale, { name: string; description: string }>
  id: string
  name: string
  productCount: number
}

export interface ProductPreview {
  markdownStyle: MarkdownStyle
  languages: Locale[]
  currencies: string[]
  product: Product
  defaultLocale: Locale
  content: Record<
    Locale,
    {
      title: string
      subtitle?: string
      buyButtonLabel: string
      secondaryCta: string
      summary: string
      summaryHtml: string
      descriptionHtml: string
    }
  >
}
