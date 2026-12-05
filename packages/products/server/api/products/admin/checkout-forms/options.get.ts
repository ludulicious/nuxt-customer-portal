import { admin } from '../../../../utils/access'
import { checkoutFormLanguages, checkoutFormOptions, checkoutMarketingOptions } from '../../../../utils/checkout-forms'

export default defineEventHandler(async (event) => {
  const { organizationId } = await admin(event)
  const [forms, marketing, languageSettings] = await Promise.all([
    checkoutFormOptions(organizationId),
    checkoutMarketingOptions(organizationId),
    checkoutFormLanguages(organizationId)
  ])
  return { forms, marketing, ...languageSettings }
})
