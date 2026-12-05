import { setMarketingAvailability } from '@nuxt-customer-portal/marketing/server/utils/access'
import { readPortalSettings } from '@nuxt-customer-portal/saas-configuration/server/utils/portal-settings'

export default defineNitroPlugin(() => {
  setMarketingAvailability(async () => {
    const { completed, settings } = await readPortalSettings()
    return completed && settings.enabledModules.includes('marketing')
  })
})
