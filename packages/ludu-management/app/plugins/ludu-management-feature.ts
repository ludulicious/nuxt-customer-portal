import { luduManagementFeature } from '../../shared/feature'

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const enabled = Boolean((config.public as { luduManagement?: { enabled?: boolean } }).luduManagement?.enabled)
  if (!enabled) {
    return
  }

  usePortalFeatures().registerFeature(luduManagementFeature)
})
