import { defineEventHandler } from 'h3'
import { isLuduManagementConfigured } from '../../../shared/types'
import { getLuduManagementServerConfig, requirePortalActor } from '../../utils/management-client'

defineRouteMeta({
  openAPI: {
    tags: ['LuduManagement'],
    operationId: 'luduManagementStatusGet',
    summary: 'Get Ludu Management module configuration status'
  }
})

export default defineEventHandler(async (event) => {
  await requirePortalActor(event, false)
  const config = getLuduManagementServerConfig()
  return {
    enabled: config.enabled,
    configured: isLuduManagementConfigured(config)
  }
})
