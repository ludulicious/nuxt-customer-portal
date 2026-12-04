import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { signupLocaleSchema, signupSlugSchema } from '../../../../shared/validation'
import { liveMarketingEnabled } from '../../../utils/access'
import { liveSignupForm, publicSignupCopy } from '../../../utils/signup-forms'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!(await liveMarketingEnabled())) {
    throw createError({ statusCode: 404 })
  }
  const slug = parseInput(signupSlugSchema, getRouterParam(event, 'slug'))
  const locale = signupLocaleSchema.safeParse(getQuery(event).locale).data
  return publicSignupCopy(await liveSignupForm(slug), locale)
})
