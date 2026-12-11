import { defineEventHandler } from 'h3'
import { db } from '@nuxt-customer-portal/core/server/utils/db'
import { organization as organizationTable } from '@nuxt-customer-portal/core/server/db/schema/auth-schema'
import { mapPortalOrganizationToTenantPayload, type LuduTenantDto } from '../../../../shared/types'
import { managementRequest, requireLuduManagementConfig, requirePortalActor } from '../../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementTenantsSyncPost',
    summary: 'Sync portal organizations into Ludu Management tenants (reusing portal identity)'
  }
})

export default defineEventHandler(async (event) => {
  const config = requireLuduManagementConfig()
  const actor = await requirePortalActor(event, true)

  const orgs = await db.select().from(organizationTable)
  const synced: LuduTenantDto[] = []

  for (const org of orgs) {
    const payload = mapPortalOrganizationToTenantPayload({
      id: org.id,
      slug: org.slug || org.id,
      name: org.name,
      organizationType: org.organizationType
    })
    const tenant = await managementRequest<LuduTenantDto>(config, actor, '/v1/tenants', {
      method: 'POST',
      body: payload
    })
    synced.push(tenant)
  }

  return { syncedCount: synced.length, tenants: synced }
})
