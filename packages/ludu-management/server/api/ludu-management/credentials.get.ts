import { createError, defineEventHandler, getQuery } from 'h3'
import type { LuduApiKeyMetadataDto } from '../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireLuduManagementConfig,
  requirePortalActor
} from '../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementCredentialsGet',
    summary: 'List API key metadata for a tenant'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, false)
  const query = getQuery(event)
  const tenantId = typeof query.tenantId === 'string' ? query.tenantId.trim() : ''
  if (!tenantId) {
    throw createError({ statusCode: 400, message: 'tenantId query parameter is required.' })
  }

  await enforceManagementAuthorization(config, actor, tenantId, 'credentials:read')
  const serviceKey =
    typeof query.serviceKey === 'string' && query.serviceKey.trim()
      ? `?serviceKey=${encodeURIComponent(query.serviceKey.trim())}`
      : ''

  return await managementRequest<{ keys: LuduApiKeyMetadataDto[] }>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenantId)}/credentials${serviceKey}`
  )
})
