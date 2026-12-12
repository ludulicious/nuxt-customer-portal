import { defineEventHandler } from 'h3'
import {
  canClientActorManageTenant,
  isLuduManagementConfigured,
  type LuduClientTenantStatusDto
} from '../../../../shared/types'
import {
  getLuduManagementServerConfig,
  lookupLinkedTenantForActor,
  requirePortalActor
} from '../../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientTenantGet',
    summary: 'Check whether the active portal organization is linked to an active Ludu tenant'
  }
})

export default defineEventHandler(async (event): Promise<LuduClientTenantStatusDto> => {
  const config = getLuduManagementServerConfig()
  if (!isLuduManagementConfigured(config)) {
    return { enabled: false, linked: false, tenant: null, canManage: false }
  }

  const actor = await requirePortalActor(event, false)
  if (!actor.organizationId) {
    return { enabled: true, linked: false, tenant: null, canManage: false }
  }

  try {
    const tenant = await lookupLinkedTenantForActor(config, actor)
    if (!tenant) {
      return { enabled: true, linked: false, tenant: null, canManage: false }
    }
    return {
      enabled: true,
      linked: true,
      tenant,
      canManage: canClientActorManageTenant(actor)
    }
  } catch {
    return { enabled: true, linked: false, tenant: null, canManage: false }
  }
})
