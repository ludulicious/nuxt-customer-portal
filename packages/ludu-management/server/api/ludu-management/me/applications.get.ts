import { defineEventHandler } from 'h3'
import type { LuduApplicationDto } from '../../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientApplicationsGet',
    summary: 'List registered applications/websites for the active organization tenant'
  }
})

export default defineEventHandler(async (event) => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  await enforceManagementAuthorization(config, actor, tenant.tenantId, 'applications:read')

  return await managementRequest<{ applications: LuduApplicationDto[] }>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/applications`
  )
})
