import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildManagementHeaders,
  buildPortalAuthzPayload,
  deriveServiceKeyFromScopes,
  isLuduManagementConfigured,
  keyMatchesServiceFilter,
  mapPortalOrganizationToTenantPayload,
  slugifyAppKey
} from '../shared/types'
import { luduManagementFeature } from '../shared/feature'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

test('unconfigured ludu-management module defaults to disabled with zero impact', () => {
  assert.equal(isLuduManagementConfigured(undefined), false)
  assert.equal(
    isLuduManagementConfigured({ enabled: false, baseUrl: 'http://127.0.0.1:5650', adminApiKey: 'k' }),
    false
  )
  assert.equal(isLuduManagementConfigured({ enabled: true, baseUrl: '', adminApiKey: 'k' }), false)
  assert.equal(isLuduManagementConfigured({ enabled: true, baseUrl: 'http://127.0.0.1:5650', adminApiKey: '' }), false)
  assert.equal(
    isLuduManagementConfigured({ enabled: true, baseUrl: 'http://127.0.0.1:5650', adminApiKey: 'secret-key' }),
    true
  )
})

test('portal organizations map directly to Management tenants without duplicating identity', () => {
  const payload = mapPortalOrganizationToTenantPayload({
    id: 'org_nanoid_abc123',
    slug: 'acme',
    name: 'Acme BV',
    organizationType: 'CLIENT'
  })

  assert.deepEqual(payload, {
    externalOrganizationId: 'org_nanoid_abc123',
    slug: 'acme',
    name: 'Acme BV',
    organizationType: 'CLIENT',
    isActive: true
  })
})

test('management headers forward effective actor and original impersonator when impersonating', () => {
  const normal = buildManagementHeaders('mgmt-key', {
    userId: 'user_1',
    systemRole: 'admin'
  })
  assert.equal(normal['X-Management-Key'], 'mgmt-key')
  assert.equal(normal['X-Ludu-Actor-Effective'], 'user_1')
  assert.equal(normal['X-Ludu-Actor-Original'], undefined)

  const impersonated = buildManagementHeaders('mgmt-key', {
    userId: 'user_customer_2',
    systemRole: 'user',
    impersonatedBy: 'admin_operator_9'
  })
  assert.equal(impersonated['X-Ludu-Actor-Effective'], 'user_customer_2')
  assert.equal(impersonated['X-Ludu-Actor-Original'], 'admin_operator_9')
})

test('portal authz payload matches Management backend evaluation contract', () => {
  const payload = buildPortalAuthzPayload('tenant-guid-1', 'credentials:rotate', {
    userId: 'user_42',
    systemRole: 'user',
    organizationRole: 'owner'
  })

  assert.deepEqual(payload, {
    tenantId: 'tenant-guid-1',
    principalId: 'user_42',
    systemRole: 'user',
    organizationRole: 'owner',
    operation: 'credentials:rotate',
    requiredProductId: undefined,
    requiredFeature: undefined,
    clientSurface: 'portal'
  })
})

test('ludu-management English and Dutch locale trees match completely', async () => {
  const en = JSON.parse(await readFile(join(packageRoot, 'i18n/locales/en.json'), 'utf8')) as Record<string, unknown>
  const nl = JSON.parse(await readFile(join(packageRoot, 'i18n/locales/nl.json'), 'utf8')) as Record<string, unknown>
  const flatten = (obj: unknown, prefix = ''): string[] =>
    obj && typeof obj === 'object'
      ? Object.entries(obj).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k))
      : [prefix]

  assert.deepEqual(flatten(en).sort(), flatten(nl).sort())
  assert.equal(luduManagementFeature.id, 'ludu-management')
  assert.equal(luduManagementFeature.modules?.length, 1)
  assert.deepEqual(
    luduManagementFeature.modules?.[0]?.menuItems?.map((item) => item.id),
    ['overview', 'applications', 'services', 'credentials']
  )
})

test('slugifyAppKey normalizes website names into safe application identifiers', () => {
  assert.equal(slugifyAppKey('Duikersgids Main Site!'), 'duikersgids-main-site')
  assert.equal(slugifyAppKey('  Marpos_Web 2026  '), 'marpos-web-2026')
})

test('multi-service API keys derive wildcard serviceKey and match service filters by granted scopes', () => {
  assert.equal(deriveServiceKeyFromScopes(['push:ingest', 'push:read']), 'push')
  assert.equal(deriveServiceKeyFromScopes(['push:ingest', 'analytics:read']), '*')
  assert.equal(deriveServiceKeyFromScopes(['*']), '*')

  const multiKey = { serviceKey: '*', scopes: ['push:ingest', 'analytics:read'] }
  assert.equal(keyMatchesServiceFilter(multiKey, 'all'), true)
  assert.equal(keyMatchesServiceFilter(multiKey, 'multi'), true)
  assert.equal(keyMatchesServiceFilter(multiKey, 'push'), true)
  assert.equal(keyMatchesServiceFilter(multiKey, 'analytics'), true)
  assert.equal(keyMatchesServiceFilter(multiKey, 'workflows'), false)
})
