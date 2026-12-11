import { defineEventHandler } from 'h3'
import type { LuduTenantDto } from '../../../shared/types'
import { managementRequest, requireLuduManagementConfig, requirePortalActor } from '../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementTenantsGet',
    summary: 'List tenants registered in Ludu Management'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, true)
  return await managementRequest<{ tenants: LuduTenantDto[] }>(config, actor, '/v1/tenants')
})
