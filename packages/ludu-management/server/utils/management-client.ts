import { createError, type H3Event } from 'h3'
import { auth } from '@nuxt-customer-portal/core/server/utils/auth'
import { getUserOrganizationRole } from '@nuxt-customer-portal/core/server/utils/permissions'
import { getActiveOrganizationId, type PortalSession } from '@nuxt-customer-portal/core/shared/portal-session'
import {
  buildManagementHeaders,
  buildPortalAuthzPayload,
  canClientActorManageTenant,
  isLuduManagementConfigured,
  type LuduAuthzDecisionDto,
  type LuduManagementConfig,
  type LuduTenantDto,
  type PortalActorContext
} from '../../shared/types'

export function getLuduManagementServerConfig(): LuduManagementConfig {
  const runtime = useRuntimeConfig() as { luduManagement?: Partial<LuduManagementConfig> }
  const cfg = runtime.luduManagement
  return {
    enabled: Boolean(cfg?.enabled),
    baseUrl: (cfg?.baseUrl || '').trim().replace(/\/+$/, ''),
    adminApiKey: (cfg?.adminApiKey || '').trim()
  }
}

export function requireLuduManagementConfig(): LuduManagementConfig {
  const config = getLuduManagementServerConfig()
  if (!isLuduManagementConfigured(config)) {
    throw createError({
      statusCode: 404,
      message: 'Ludu Management module is not configured.'
    })
  }
  return config
}

export async function requirePortalActor(event: H3Event, requireSystemAdmin = false): Promise<PortalActorContext> {
  const rawSession = await auth.api.getSession({ headers: event.headers })
  if (!rawSession?.user) {
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }

  const portalSession = rawSession as unknown as PortalSession & {
    impersonatedBy?: string | null
    session?: { activeOrganizationId?: string | null; impersonatedBy?: string | null }
  }
  const user = portalSession.user as { id: string; role?: string | null }
  const systemRole = user.role || 'user'
  if (requireSystemAdmin && systemRole !== 'admin') {
    throw createError({ statusCode: 403, message: 'Admin access required' })
  }

  const organizationId = getActiveOrganizationId(portalSession)
  const impersonatedBy = portalSession.session?.impersonatedBy ?? portalSession.impersonatedBy ?? null
  const organizationRole = organizationId ? await getUserOrganizationRole(user.id, organizationId) : null

  return {
    userId: user.id,
    systemRole,
    organizationId,
    organizationRole,
    impersonatedBy
  }
}

export async function managementRequest<T>(
  config: LuduManagementConfig,
  actor: PortalActorContext,
  path: string,
  options?: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown }
): Promise<T> {
  const url = `${config.baseUrl}/api${path.startsWith('/') ? path : `/${path}`}`
  const response = await fetch(url, {
    method: options?.method ?? 'GET',
    headers: buildManagementHeaders(config.adminApiKey, actor),
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw createError({
      statusCode: response.status,
      message: text || `Ludu Management request failed (${response.status})`
    })
  }

  return (await response.json()) as T
}

export async function enforceManagementAuthorization(
  config: LuduManagementConfig,
  actor: PortalActorContext,
  tenantId: string,
  operation: string
): Promise<LuduAuthzDecisionDto> {
  const decision = await managementRequest<LuduAuthzDecisionDto>(config, actor, '/v1/authz/evaluate', {
    method: 'POST',
    body: buildPortalAuthzPayload(tenantId, operation, actor)
  })

  if (!decision.allowed) {
    throw createError({
      statusCode: 403,
      message: decision.detail || `Operation '${operation}' denied (${decision.reasonCode}).`
    })
  }

  return decision
}

export async function lookupLinkedTenantForActor(
  config: LuduManagementConfig,
  actor: PortalActorContext
): Promise<LuduTenantDto | null> {
  if (!actor.organizationId) {
    return null
  }
  const res = await managementRequest<{ tenants: LuduTenantDto[] }>(
    config,
    actor,
    `/v1/tenants?externalOrganizationId=${encodeURIComponent(actor.organizationId)}&includeInactive=false`
  )
  return res.tenants.find((tenant) => tenant.externalOrganizationId === actor.organizationId && tenant.isActive) ?? null
}

export async function requireClientLinkedTenant(event: H3Event): Promise<{
  config: LuduManagementConfig
  actor: PortalActorContext
  tenant: LuduTenantDto
  canManage: boolean
}> {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, false)
  if (!actor.organizationId) {
    throw createError({
      statusCode: 403,
      message: 'Active organization is required.'
    })
  }

  const tenant = await lookupLinkedTenantForActor(config, actor)
  if (!tenant) {
    throw createError({
      statusCode: 403,
      message: 'Organization is not linked to an active Ludu tenant.'
    })
  }

  return {
    config,
    actor,
    tenant,
    canManage: canClientActorManageTenant(actor)
  }
}
