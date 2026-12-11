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
