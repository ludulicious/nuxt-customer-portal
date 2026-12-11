import { defineEventHandler } from 'h3'
import type { LuduServiceDto } from '../../../shared/types'
import { managementRequest, requireLuduManagementConfig, requirePortalActor } from '../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementServicesGet',
    summary: 'List discovered Ludu services from Ludu Management'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, true)
  return await managementRequest<{ services: LuduServiceDto[] }>(config, actor, '/v1/services')
})
