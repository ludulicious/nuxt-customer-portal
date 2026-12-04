import { marketingFeature } from '../../shared/feature'

export default defineNuxtPlugin(() => {
  const { registerFeature } = usePortalFeatures()
  registerFeature(marketingFeature)
})
