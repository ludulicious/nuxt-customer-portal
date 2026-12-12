import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { z } from 'zod'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../../../utils/management-client'

const revokeClientKeySchema = z.object({
  reason: z.string().optional()
})

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientCredentialRevokePost',
    summary: 'Revoke an API key immediately for the active organization tenant'
  }
})

export default defineEventHandler(async (event) => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  const keyId = getRouterParam(event, 'keyId')?.trim()
  if (!keyId) {
    throw createError({ statusCode: 400, message: 'keyId route parameter is required.' })
  }

  const raw = await readBody(event).catch(() => ({}))
  const parsed = revokeClientKeySchema.safeParse(raw ?? {})
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid request body' })
  }

  await enforceManagementAuthorization(config, actor, tenant.tenantId, 'credentials:revoke')

  return await managementRequest(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/credentials/${encodeURIComponent(keyId)}/revoke`,
    {
      method: 'POST',
      body: {
        tenantId: tenant.tenantId,
        keyId,
        reason: parsed.data.reason
      }
    }
  )
})
