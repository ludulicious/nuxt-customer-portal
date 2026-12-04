import { rateLimit } from '@nuxt-customer-portal/products/server/utils/access'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { liveSignupSubmissionSchema, signupSlugSchema } from '../../../../shared/validation'
import { liveMarketingEnabled } from '../../../utils/access'
import { senderRow } from '../../../utils/sender'
import { liveSignupForm } from '../../../utils/signup-forms'
import { submitSignupForm } from '../../../utils/signup-submission'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!(await liveMarketingEnabled())) {
    throw createError({ statusCode: 404 })
  }
  await rateLimit(`marketing-signup:ip:${getRequestIP(event) || 'unknown'}`, 15)
  const slug = parseInput(signupSlugSchema, getRouterParam(event, 'slug'))
  const input = parseInput(liveSignupSubmissionSchema, await readBody(event))
  const form = await liveSignupForm(slug)
  await rateLimit(`marketing-signup:email:${form.store_id}:${input.email}`, 3)
  if (!(await senderRow(form.store_id))) {
    throw createError({ statusCode: 503 })
  }
  await submitSignupForm(slug, input)
  return { success: true }
})
