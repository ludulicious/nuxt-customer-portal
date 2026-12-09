import { requireActiveOrganizationRole } from '@nuxt-customer-portal/core/server/portal'
import { listClientApprovalFilterOptions } from '@nuxt-customer-portal/timesheets/server/utils/client-approval-feed'

export default defineEventHandler(async (event) => {
  const { session, organizationId, role } = await requireActiveOrganizationRole(event)
  const isAdmin = role === 'owner' || role === 'admin' || session.user.role === 'admin'
  return listClientApprovalFilterOptions(organizationId, session.user.id, isAdmin)
})
