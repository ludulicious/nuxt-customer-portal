import { defineEventHandler } from 'h3'
import {
  sanitizeServicesForClient,
  type LuduClientServiceCapabilityDto,
  type LuduServiceDto
} from '../../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientCapabilitiesGet',
    summary: 'List sanitized Ludu service capabilities available for client API key scopes'
  }
})

export default defineEventHandler(async (event): Promise<{ services: LuduClientServiceCapabilityDto[] }> => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  await enforceManagementAuthorization(config, actor, tenant.tenantId, 'credentials:read')

  const res = await managementRequest<{ services: LuduServiceDto[] }>(config, actor, '/v1/services')
  return {
    services: sanitizeServicesForClient(res.services)
  }
})
