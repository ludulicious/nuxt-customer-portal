import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { z } from 'zod'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireLuduManagementConfig,
  requirePortalActor
} from '../../../../utils/management-client'

const revokeSchema = z.object({
  tenantId: z.string().min(1),
  reason: z.string().optional()
})

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementCredentialRevokePost',
    summary: 'Revoke an API key immediately via Ludu Management'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, false)
  const keyId = getRouterParam(event, 'keyId')?.trim()
  if (!keyId) {
    throw createError({ statusCode: 400, message: 'keyId route parameter is required.' })
  }

  const raw = await readBody(event)
  const parsed = revokeSchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid request body' })
  }

  await enforceManagementAuthorization(config, actor, parsed.data.tenantId, 'credentials:revoke')

  return await managementRequest(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(parsed.data.tenantId)}/credentials/${encodeURIComponent(keyId)}/revoke`,
    {
      method: 'POST',
      body: {
        tenantId: parsed.data.tenantId,
        keyId,
        reason: parsed.data.reason
      }
    }
  )
})
