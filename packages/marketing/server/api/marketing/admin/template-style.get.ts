import { marketingAdmin } from '../../../utils/access'
import { marketingStyle } from '../../../utils/template-style'
import { resolvePortalEmailBranding } from '@nuxt-customer-portal/core/server/utils/portal-email'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const [style, brand] = await Promise.all([marketingStyle(organizationId), resolvePortalEmailBranding()])
  return {
    style,
    brand: { name: brand.brandName, accent: brand.primaryColor, logo: brand.brandLogoLight || brand.brandLogoDark }
  }
})
