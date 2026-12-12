import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import type { LuduApplicationDto } from '../../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireClientLinkedTenant
} from '../../../utils/management-client'

const upsertClientApplicationSchema = z.object({
  appKey: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9][a-z0-9._-]*$/i, 'Use letters, numbers, dots, underscores, or hyphens.'),
  name: z.string().trim().min(1).max(256),
  environment: z.enum(['production', 'staging', 'development']).default('production'),
  isActive: z.boolean().default(true)
})

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementClientApplicationsPost',
    summary: 'Register or update an application/website for the active organization tenant'
  }
})

export default defineEventHandler(async (event) => {
  const { config, actor, tenant } = await requireClientLinkedTenant(event)
  const raw = await readBody(event)
  const parsed = upsertClientApplicationSchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid application payload.' })
  }

  await enforceManagementAuthorization(config, actor, tenant.tenantId, 'applications:write')
  const input = parsed.data

  return await managementRequest<LuduApplicationDto>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(tenant.tenantId)}/applications`,
    {
      method: 'POST',
      body: {
        tenantId: tenant.tenantId,
        appKey: input.appKey.toLowerCase(),
        name: input.name,
        environment: input.environment,
        isActive: input.isActive
      }
    }
  )
})
