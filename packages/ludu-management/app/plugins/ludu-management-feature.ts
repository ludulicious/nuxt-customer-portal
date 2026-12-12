import { createLuduManagementFeature } from '../../shared/feature'
import type { LuduClientTenantStatusDto } from '../../shared/types'

const apiFetch = $fetch as <T>(url: string, opts?: Record<string, unknown>) => Promise<T>

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const enabled = Boolean((config.public as { luduManagement?: { enabled?: boolean } }).luduManagement?.enabled)
  if (!enabled) {
    return
  }

  const portalFeatures = usePortalFeatures()
  portalFeatures.registerFeature(createLuduManagementFeature(false))

  if (!import.meta.client) {
    return
  }

  const { isAuthenticated, activeOrganizationId, activeOrganizationType, activeOrganizationRole } = usePortalSession()
  let lastRequestId = 0

  watch(
    [isAuthenticated, activeOrganizationId, activeOrganizationType, activeOrganizationRole],
    async ([authed, orgId, orgType, orgRole]) => {
      const requestId = ++lastRequestId
      const isClientManager =
        Boolean(authed) && Boolean(orgId) && orgType === 'CLIENT' && (orgRole === 'owner' || orgRole === 'admin')

      if (!isClientManager) {
        portalFeatures.registerFeature(createLuduManagementFeature(false))
        return
      }

      try {
        const status = await apiFetch<LuduClientTenantStatusDto>('/api/ludu-management/me/tenant')
        if (requestId !== lastRequestId) {
          return
        }
        portalFeatures.registerFeature(
          createLuduManagementFeature(Boolean(status.enabled && status.linked && status.tenant))
        )
      } catch {
        if (requestId === lastRequestId) {
          portalFeatures.registerFeature(createLuduManagementFeature(false))
        }
      }
    },
    { immediate: true }
  )
})
