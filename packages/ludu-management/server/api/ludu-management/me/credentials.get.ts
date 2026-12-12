import { defineEventHandler, getQuery } from 'h3'
import type { LuduApiKeyMetadataDto } from '../../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientCredentialsGet',
    summary: 'List API key metadata for the active organization tenant'
  }
})

export default defineEventHandler(async (event) => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  await enforceManagementAuthorization(config, actor, tenant.tenantId, 'credentials:read')

  const query = getQuery(event)
  const serviceKey =
    typeof query.serviceKey === 'string' && query.serviceKey.trim()
      ? `?serviceKey=${encodeURIComponent(query.serviceKey.trim())}`
      : ''

  return await managementRequest<{ keys: LuduApiKeyMetadataDto[] }>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/credentials${serviceKey}`
  )
})
