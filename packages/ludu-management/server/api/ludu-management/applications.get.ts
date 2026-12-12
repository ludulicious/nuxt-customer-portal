import { createError, defineEventHandler, getQuery } from 'h3'
import type { LuduApplicationDto } from '../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireLuduManagementConfig,
  requirePortalActor
} from '../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementApplicationsGet',
    summary: 'List registered applications/websites for a tenant'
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

  await enforceManagementAuthorization(config, actor, tenantId, 'applications:read')

  return await managementRequest<{ applications: LuduApplicationDto[] }>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenantId)}/applications`
  )
})
