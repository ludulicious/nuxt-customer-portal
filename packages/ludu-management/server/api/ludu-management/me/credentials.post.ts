import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import type { LuduIssuedApiKeyDto } from '../../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../utils/management-client'

const createClientKeySchema = z.object({
  serviceKey: z.string().min(1),
  applicationId: z.string().optional(),
  credentialSetName: z.string().default('default'),
  scopes: z.array(z.string().min(1)).min(1),
  rotate: z.boolean().default(false),
  revokeKeyId: z.string().optional()
})

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientCredentialsPost',
    summary: 'Create or rotate an API key for the active organization tenant'
  }
})

export default defineEventHandler(async (event) => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  const raw = await readBody(event)
  const parsed = createClientKeySchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid request body' })
  }

  const input = parsed.data
  const op = input.rotate ? 'credentials:rotate' : 'credentials:create'
  await enforceManagementAuthorization(config, actor, tenant.tenantId, op)

  const endpoint = input.rotate
    ? `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/credentials/rotate`
    : `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/credentials`

  return await managementRequest<LuduIssuedApiKeyDto>(config, actor, endpoint, {
    method: 'POST',
    body: {
      tenantId: tenant.tenantId,
      applicationId: input.applicationId || undefined,
      serviceKey: input.serviceKey,
      credentialSetName: input.credentialSetName,
      scopes: input.scopes,
      revokeKeyId: input.revokeKeyId || undefined
    }
  })
})
