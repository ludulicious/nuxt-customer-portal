import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import type { LuduIssuedApiKeyDto } from '../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireLuduManagementConfig,
  requirePortalActor
} from '../../utils/management-client'

const createKeySchema = z.object({
  tenantId: z.string().min(1),
  serviceKey: z.string().min(1),
  applicationId: z.string().optional(),
  credentialSetName: z.string().default('default'),
  scopes: z.array(z.string().min(1)).default([]),
  rotate: z.boolean().default(false),
  revokeKeyId: z.string().optional()
})

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementCredentialsPost',
    summary: 'Create or rotate an API key via Ludu Management (max two active enforced)'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, false)
  const raw = await readBody(event)
  const parsed = createKeySchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid request body' })
  }

  const input = parsed.data
  const op = input.rotate ? 'credentials:rotate' : 'credentials:create'
  await enforceManagementAuthorization(config, actor, input.tenantId, op)

  const endpoint = input.rotate
    ? `/v1/tenants/${encodeURIComponent(input.tenantId)}/credentials/rotate`
    : `/v1/tenants/${encodeURIComponent(input.tenantId)}/credentials`

  return await managementRequest<LuduIssuedApiKeyDto>(config, actor, endpoint, {
    method: 'POST',
    body: {
      tenantId: input.tenantId,
      applicationId: input.applicationId || undefined,
      serviceKey: input.serviceKey,
      credentialSetName: input.credentialSetName,
      scopes: input.scopes,
      revokeKeyId: input.revokeKeyId || undefined
    }
  })
})
