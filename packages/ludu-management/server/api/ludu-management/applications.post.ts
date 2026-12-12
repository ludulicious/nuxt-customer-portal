import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import type { LuduApplicationDto } from '../../../shared/types'
import {
  enforceManagementAuthorization,
  managementRequest,
  requireLuduManagementConfig,
  requirePortalActor
} from '../../utils/management-client'

const upsertApplicationSchema = z.object({
  tenantId: z.string().min(1),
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
    operationId: 'luduManagementApplicationsPost',
    summary: 'Register or update an application/website for a tenant'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, false)
  const raw = await readBody(event)
  const parsed = upsertApplicationSchema.safeParse(raw)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: parsed.error.issues[0]?.message || 'Invalid application payload.' })
  }

  const input = parsed.data
  await enforceManagementAuthorization(config, actor, input.tenantId, 'applications:write')

  return await managementRequest<LuduApplicationDto>(
    config,
    actor,
    `/v1/tenants/${encodeURIComponent(input.tenantId)}/applications`,
    {
      method: 'POST',
      body: {
        tenantId: input.tenantId,
        appKey: input.appKey.toLowerCase(),
        name: input.name,
        environment: input.environment,
        isActive: input.isActive
      }
    }
  )
})
