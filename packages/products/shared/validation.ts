import { planSchema } from './subscriptions'
import { countryCodes } from './countries'
import { z } from 'zod'
import { checkoutFormSubmissionSchema } from './checkout-forms'
import { purchasedLinksSchema, type PurchasedLink } from './links'
import { productPlanningSchema, defaultPlanning } from './planning'
import { markdownStyleSchema } from './markdown-style'
import { portalLanguageCodes } from '@nuxt-customer-portal/core/shared/languages'
import { checkoutAppearanceSchema, defaultCheckoutAppearance } from './checkout-appearance'

export const localeSchema = z.enum(portalLanguageCodes).default('en')
const text = (max: number) => z.string().trim().max(max)
const copy = z.object({
  rightLabels: z
    .array(z.object({ right: text(100).min(1), label: text(200) }))
    .max(100)
    .optional(),
  title: text(200),
  subtitle: text(200).default(''),
  buyButtonLabel: text(80).default(''),
  secondaryCta: text(200).default(''),
  summary: text(1000),
  description: text(50000)
})
export const productCurrencies = [
  'EUR',
  'USD',
  'GBP',
  'CAD',
  'AUD',
  'NZD',
  'CHF',
  'DKK',
  'NOK',
  'SEK',
  'PLN',
  'CZK',
  'HUF',
  'RON',
  'JPY',
  'HKD',
  'SGD',
  'AED'
] as const
export const priceSchema = z.object({
  currency: z.string().refine((value) => (productCurrencies as readonly string[]).includes(value)),
  amount: z.number().int().positive().max(100000000),
  taxBehavior: z.enum(['inclusive', 'exclusive'])
})
const productShape = {
  subscription: planSchema.optional(),
  requiresFulfillment: z.boolean().default(false),
  visibility: z.enum(['listed', 'unlisted']).default('listed'),
  planning: productPlanningSchema.default(defaultPlanning()),
  isFree: z.boolean().default(false),
  slug: text(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .or(z.literal('')),
  type: z.enum(['digital', 'service', 'subscription']),
  categoryId: text(100).min(1).nullable().default(null),
  status: z.enum(['draft', 'published', 'archived']),
  content: z.object({ en: copy, nl: copy }),
  taxCode: z.string().regex(/^txcd_\d{8}$/),
  nextSteps: z.object({ en: text(5000), nl: text(5000) }),
  imageSelection: z.literal('ordered').optional(),
  imageIds: z.array(text(100).min(1)).max(20),
  thumbnailImageId: text(100).min(1).nullable().default(null),
  galleryImageIds: z.array(text(100).min(1)).max(20).default([]),
  detailImageIds: z.array(text(100).min(1)).max(20).default([]),
  fileIds: z.array(text(100).min(1)).max(100),
  links: purchasedLinksSchema.default([]),
  fileNames: z.record(z.string(), z.object({ en: text(200), nl: text(200) })).default({}),
  videoUrl: z
    .string()
    .max(2000)
    .refine((v) => !v || (/^https:\/\//.test(v) && z.string().url().safeParse(v).success)),
  prices: z.array(priceSchema.extend({ amount: z.number().int().nonnegative().max(100000000) })).max(30)
}
const validateProduct = (v: z.infer<ReturnType<typeof z.object<typeof productShape>>>, ctx: z.RefinementCtx) => {
  if (v.type === 'subscription') {
    const plan = v.subscription
    const fail = (field: string) =>
      ctx.addIssue({ code: 'custom', path: ['subscription', field], message: 'Invalid plan terms' })
    if (!plan) {
      fail('family')
    } else {
      if (v.isFree && (plan.trialDays || plan.fallback || v.prices.some((p) => p.amount !== 0))) {
        fail('trialDays')
      }
      if (plan.reminderDays && plan.reminderDays >= plan.trialDays) {
        fail('reminderDays')
      }
      if (!v.isFree) {
        for (const field of ['retryDays', 'paymentReminderDays'] as const) {
          const days = plan[field] ?? []
          if (new Set(days).size !== days.length || days.some((day) => day >= plan.graceDays)) {
            fail(field)
          }
        }
        if (!v.prices.length) {
          fail('intervals')
        }
        v.prices.forEach((price, index) => {
          if (price.amount === 0 || price.amount > 99999999) {
            ctx.addIssue({ code: 'custom', path: ['prices', index, 'amount'], message: 'Invalid subscription price' })
          }
        })
      }
      if (plan.intervals === 'both' && !v.isFree) {
        for (const price of v.prices) {
          if (!(price.currency in plan.annual)) {
            ctx.addIssue({
              code: 'custom',
              path: ['subscription', 'annual', price.currency],
              message: 'Missing annual price'
            })
          }
        }
        if (Object.keys(plan.annual).some((currency) => !v.prices.some((p) => p.currency === currency))) {
          fail('annual')
        }
      } else if (Object.keys(plan.annual).length) {
        fail('annual')
      }
    }
  } else if (v.subscription) {
    ctx.addIssue({ code: 'custom', path: ['type'], message: 'Unexpected plan' })
  }
  if (v.visibility === 'listed' && !v.slug) {
    ctx.addIssue({ code: 'custom', path: ['slug'], message: 'A slug is required' })
  }
  if (v.planning.enabled && v.type !== 'service') {
    ctx.addIssue({ code: 'custom', path: ['planning.enabled'], message: 'Only service products can be plannable' })
  }
  const imageIds = new Set(v.imageIds)
  for (const [field, ids] of [
    ['galleryImageIds', v.galleryImageIds],
    ['detailImageIds', v.detailImageIds]
  ] as const) {
    if (new Set(ids).size !== ids.length || ids.some((id) => !imageIds.has(id))) {
      ctx.addIssue({ code: 'custom', path: [field], message: 'Select images from this product library' })
    }
  }
  if (v.thumbnailImageId && !imageIds.has(v.thumbnailImageId)) {
    ctx.addIssue({ code: 'custom', path: ['thumbnailImageId'], message: 'Select an image from this product library' })
  }
  if (!v.content.en.title && !v.content.nl.title) {
    ctx.addIssue({ code: 'custom', path: ['content.en.title'], message: 'A title is required' })
  }
  if (new Set(v.prices.map((p) => p.currency)).size !== v.prices.length) {
    ctx.addIssue({ code: 'custom', path: ['prices'], message: 'Only one price per currency' })
  }
  if (v.status === 'published' && !v.isFree && v.type !== 'subscription') {
    v.prices.forEach((price, index) => {
      if (price.amount <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['prices', index, 'amount'],
          message: 'Paid products need a positive price'
        })
      }
    })
  }
  if (v.status === 'published' && !v.isFree && !v.prices.length) {
    ctx.addIssue({ code: 'custom', path: ['prices'], message: 'A paid product needs a price' })
  }
  if (v.status === 'published' && v.type === 'digital' && !v.fileIds.length && !v.links.length) {
    ctx.addIssue({ code: 'custom', path: ['fileIds'], message: 'A digital product needs a file or link' })
  }
  if (v.status === 'published' && !v.thumbnailImageId) {
    ctx.addIssue({ code: 'custom', path: ['thumbnailImageId'], message: 'Choose a thumbnail image' })
  }
  if (v.status === 'published' && !v.galleryImageIds.length) {
    ctx.addIssue({ code: 'custom', path: ['galleryImageIds'], message: 'Choose at least one gallery image' })
  }
  if (v.status === 'published' && !v.detailImageIds.length) {
    ctx.addIssue({ code: 'custom', path: ['detailImageIds'], message: 'Choose at least one product details image' })
  }
}
export const productSchema = z.object(productShape).superRefine(validateProduct)
export const productPricingSchema = z
  .object({ isFree: productShape.isFree, prices: productShape.prices })
  .superRefine((value, ctx) => {
    if (value.isFree) {
      return
    }
    if (!value.prices.length) {
      ctx.addIssue({ code: 'custom', path: ['prices'], message: 'A paid product needs a price' })
    }
    if (new Set(value.prices.map((price) => price.currency)).size !== value.prices.length) {
      ctx.addIssue({ code: 'custom', path: ['prices'], message: 'Only one price per currency' })
    }
    value.prices.forEach((price, index) => {
      if (price.amount <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['prices', index, 'amount'],
          message: 'Paid products need a positive price'
        })
      }
    })
  })

export const productContentSchema = z
  .object({
    content: z.object({ en: copy, nl: copy }),
    nextSteps: z.object({ en: text(5000), nl: text(5000) })
  })
  .superRefine((value, ctx) => {
    if (!value.content.en.title && !value.content.nl.title) {
      ctx.addIssue({ code: 'custom', path: ['content.en.title'], message: 'A title is required' })
    }
  })

export const productCreateSchema = z
  .object({ ...productShape, categoryId: text(100).min(1) })
  .superRefine(validateProduct)

export const billingSchema = z
  .object({
    type: z.enum(['person', 'organization']),
    firstName: text(100),
    lastName: text(100),
    name: text(200).min(1),
    email: z
      .string()
      .email()
      .transform((v) => v.toLowerCase()),
    company: text(200),
    address: text(2000).min(5),
    country: z.string().regex(/^[A-Z]{2}$/),
    registrationNumber: text(100),
    vatNumber: text(100),
    clientId: text(100).optional()
  })
  .superRefine((v, c) => {
    if (v.type === 'person' && !v.firstName) {
      c.addIssue({ code: 'custom', path: ['firstName'], message: 'First name is required' })
    }
    if (v.type === 'person' && !v.lastName) {
      c.addIssue({ code: 'custom', path: ['lastName'], message: 'Last name is required' })
    }
    if (v.type === 'organization' && !v.company) {
      c.addIssue({ code: 'custom', path: ['company'], message: 'Company name is required' })
    }
  })
export const subscriptionBillingSchema = billingSchema.safeExtend({
  firstName: text(80).min(1),
  lastName: text(80).min(1),
  clientId: z.literal('').optional(),
  country: z.string().refine((value) => countryCodes.includes(value))
})
export type CheckoutBilling = z.infer<typeof billingSchema>
export const checkoutSchema = z.object({
  checkoutForm: checkoutFormSubmissionSchema.optional(),
  paymentMethod: z.enum(['online', 'invoice']).optional(),
  holdToken: z.string().min(32).max(200).optional(),
  productId: text(100).min(1),
  priceId: text(100).min(1),
  locale: localeSchema,
  returnUrl: z.string().trim().max(2000).optional(),
  billing: billingSchema,
  requestId: z.string().uuid()
})
export const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  search: text(200).default(''),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  type: z.enum(['digital', 'service', 'subscription']).optional(),
  category: text(100).optional(),
  categoryId: text(100).min(1).optional(),
  sortBy: z.enum(['title', 'updatedAt']).default('updatedAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
  locale: localeSchema,
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional()
})
export const settingsShape = {
  onlinePayment: z.boolean().default(true),
  invoicePayment: z.boolean().default(false),
  checkoutAppearance: checkoutAppearanceSchema.default(defaultCheckoutAppearance()),
  markdownStyle: markdownStyleSchema.optional(),
  currencyTaxBehavior: z
    .record(z.string(), z.enum(['inclusive', 'exclusive']))
    .refine((value) => Object.keys(value).every((currency) => productCurrencies.includes(currency as never)))
    .default({}),
  enabled: z.boolean(),
  mode: z.enum(['sandbox', 'live']).default('sandbox'),
  defaultLocale: z.enum(portalLanguageCodes),
  languages: z
    .array(z.enum(portalLanguageCodes))
    .min(1)
    .refine((values) => new Set(values).size === values.length)
    .default([...portalLanguageCodes]),
  currencies: z
    .array(z.enum(productCurrencies))
    .min(1)
    .refine((v) => new Set(v).size === v.length),
  imagePolicy: z
    .object({
      thumbnail: imageSizeSchema({ width: 400, height: 400 }),
      gallery: imageSizeSchema({ width: 800, height: 1000 }),
      detail: imageSizeSchema({ width: 1200, height: 900 })
    })
    .default({
      thumbnail: { width: 400, height: 400 },
      gallery: { width: 800, height: 1000 },
      detail: { width: 1200, height: 900 }
    })
}
export const validateSettings = (settings: z.infer<ReturnType<typeof z.object<typeof settingsShape>>>) =>
  settings.languages.includes(settings.defaultLocale)
export const settingsSchema = z.object(settingsShape).refine(validateSettings, {
  path: ['defaultLocale'],
  message: 'Choose a supported store language'
})
function imageSizeSchema(defaultValue: { width: number; height: number }) {
  return z
    .object({
      width: z.coerce.number().int().min(200).max(2400),
      height: z.coerce.number().int().min(200).max(2400)
    })
    .default(defaultValue)
}
export const storageSettingsSchema = z
  .object({
    provider: z.enum(['s3', 'bunny']).default('s3'),
    endpoint: z
      .string()
      .trim()
      .max(500)
      .refine((value) => !value || /^https?:\/\//.test(value), 'Use a valid HTTP(S) endpoint'),
    region: z.string().trim().max(100),
    bucket: z.string().trim().min(3).max(255),
    accessKeyId: z.string().trim().max(256).optional(),
    secretAccessKey: z.string().min(8).max(500).optional(),
    pathStyle: z.boolean().default(false)
  })
  .superRefine((value, context) => {
    if (value.provider === 's3' && !value.region) {
      context.addIssue({ code: 'custom', path: ['region'], message: 'S3 region is required' })
    }
  })
export const cropSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1)
  })
  .refine((v) => v.x + v.width <= 1.000001 && v.y + v.height <= 1.000001, 'Crop exceeds image bounds')
export const hasRequiredPrices = (
  product: { isFree?: boolean; prices: { currency: string; amount: number }[] },
  currencies: readonly string[]
) =>
  product.isFree ||
  currencies.every((currency) => product.prices.some((price) => price.currency === currency && price.amount > 0))

export const emptyProduct = () => ({
  requiresFulfillment: false,
  planning: defaultPlanning(),
  isFree: false,
  visibility: 'listed' as 'listed' | 'unlisted',
  slug: '',
  type: 'digital' as const,
  categoryId: null as string | null,
  status: 'draft' as const,
  content: {
    en: { title: '', subtitle: '', buyButtonLabel: '', secondaryCta: '', summary: '', description: '' },
    nl: { title: '', subtitle: '', buyButtonLabel: '', secondaryCta: '', summary: '', description: '' }
  },
  taxCode: 'txcd_10000000',
  nextSteps: { en: '', nl: '' },
  imageIds: [] as string[],
  thumbnailImageId: null as string | null,
  galleryImageIds: [] as string[],
  detailImageIds: [] as string[],
  fileIds: [] as string[],
  links: [] as PurchasedLink[],
  fileNames: {} as Record<string, Record<'en' | 'nl', string>>,
  videoUrl: '',
  prices: [{ currency: 'EUR', amount: 1000, taxBehavior: 'inclusive' as const }]
})

const categoryCopy = z.object({ name: text(100), description: text(5000) })
export const categorySchema = z.object({
  code: text(80)
    .min(1)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
    .transform((value) => value.toLowerCase()),
  content: z.object({ en: categoryCopy, nl: categoryCopy })
})
export const categoryDeleteSchema = z.object({ name: text(100).min(1) })
export const categoryListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  search: text(200).default(''),
  sortBy: z.enum(['name', 'code']).default('name'),
  sortDir: z.enum(['asc', 'desc']).default('asc'),
  locale: localeSchema
})
