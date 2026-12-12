export interface LuduManagementConfig {
  enabled: boolean
  baseUrl: string
  adminApiKey: string
}

export interface LuduTenantDto {
  tenantId: string
  externalOrganizationId: string
  slug: string
  name: string
  organizationType: string
  isActive: boolean
  createdAtUtc: string
  updatedAtUtc: string
}

export interface LuduApplicationDto {
  applicationId: string
  tenantId: string
  appKey: string
  name: string
  environment: string
  isActive: boolean
  createdAtUtc: string
}

export interface LuduServiceDto {
  serviceId: string
  serviceKey: string
  displayName: string
  baseUrl: string
  openApiUrl?: string | null
  capabilities: string[]
  version: string
  isHealthy: boolean
  lastSeenAtUtc: string
}

export interface LuduClientServiceCapabilityDto {
  serviceKey: string
  displayName: string
  capabilities: string[]
}

export interface LuduClientTenantStatusDto {
  enabled: boolean
  linked: boolean
  tenant: LuduTenantDto | null
  canManage: boolean
}

export interface LuduApiKeyMetadataDto {
  keyId: string
  credentialSetId: string
  tenantId: string
  organizationId: string
  applicationId?: string | null
  serviceKey: string
  keyPrefix: string
  scopes: string[]
  activeSlot?: number | null
  isRevoked: boolean
  createdAtUtc: string
  expiresAtUtc?: string | null
  revokedAtUtc?: string | null
  revokedBy?: string | null
  lastUsedAtUtc?: string | null
}

export interface LuduIssuedApiKeyDto {
  keyId: string
  credentialSetId: string
  tenantId: string
  organizationId: string
  applicationId?: string | null
  serviceKey: string
  keyPrefix: string
  plaintextSecretOnce: string
  scopes: string[]
  activeSlot: number
  createdAtUtc: string
  expiresAtUtc?: string | null
  replacedKeyId?: string | null
}

export interface LuduAuthzDecisionDto {
  allowed: boolean
  reasonCode: string
  detail?: string | null
  evaluatedAtUtc: string
}

export interface PortalActorContext {
  userId: string
  systemRole: string
  organizationId?: string | null
  organizationRole?: string | null
  impersonatedBy?: string | null
}

export function isLuduManagementConfigured(config?: Partial<LuduManagementConfig> | null): boolean {
  if (!config?.enabled) {
    return false
  }
  return Boolean(config.baseUrl?.trim() && config.adminApiKey?.trim())
}

export function buildManagementHeaders(adminApiKey: string, actor: PortalActorContext): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Management-Key': adminApiKey.trim(),
    'X-Ludu-Actor-Effective': actor.userId
  }
  if (actor.impersonatedBy?.trim()) {
    headers['X-Ludu-Actor-Original'] = actor.impersonatedBy.trim()
  }
  return headers
}

export function buildPortalAuthzPayload(
  tenantId: string,
  operation: string,
  actor: PortalActorContext,
  options?: { requiredProductId?: string; requiredFeature?: string }
) {
  return {
    tenantId,
    principalId: actor.userId,
    systemRole: actor.systemRole || 'user',
    organizationRole: actor.organizationRole || 'member',
    operation,
    requiredProductId: options?.requiredProductId,
    requiredFeature: options?.requiredFeature,
    clientSurface: 'portal' as const
  }
}

export function mapPortalOrganizationToTenantPayload(org: {
  id: string
  slug: string
  name: string
  organizationType?: string | null
}) {
  return {
    externalOrganizationId: org.id,
    slug: org.slug,
    name: org.name,
    organizationType: org.organizationType === 'PROVIDER' ? 'PROVIDER' : 'CLIENT',
    isActive: true
  }
}

export function deriveServiceKeyFromScopes(scopes: string[], fallbackServiceKey = '*'): string {
  const services = new Set<string>()
  for (const raw of scopes) {
    const scope = raw.trim()
    if (!scope) {
      continue
    }
    if (scope === '*') {
      return '*'
    }
    const colon = scope.indexOf(':')
    if (colon > 0) {
      services.add(scope.slice(0, colon).toLowerCase())
    }
  }

  if (services.size === 1) {
    return Array.from(services)[0]!
  }
  if (services.size > 1) {
    return '*'
  }
  return fallbackServiceKey || '*'
}

export function keyMatchesServiceFilter(
  key: Pick<LuduApiKeyMetadataDto, 'serviceKey' | 'scopes'>,
  filter: string
): boolean {
  if (!filter || filter === 'all') {
    return true
  }
  if (filter === 'multi') {
    return key.serviceKey === '*'
  }
  const target = filter.toLowerCase()
  if (key.serviceKey.toLowerCase() === target) {
    return true
  }
  if (key.serviceKey === '*') {
    return key.scopes.some((s) => s === '*' || s.toLowerCase().startsWith(`${target}:`))
  }
  return false
}

export function slugifyAppKey(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function sanitizeServicesForClient(services: readonly LuduServiceDto[]): LuduClientServiceCapabilityDto[] {
  return services.map((svc) => ({
    serviceKey: svc.serviceKey,
    displayName: svc.displayName,
    capabilities: [...svc.capabilities]
  }))
}

export function canClientActorManageTenant(
  actor: Pick<PortalActorContext, 'systemRole' | 'organizationRole'>
): boolean {
  return actor.systemRole === 'admin' || actor.organizationRole === 'owner' || actor.organizationRole === 'admin'
}
