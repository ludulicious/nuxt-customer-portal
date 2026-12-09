import { requireActiveOrganizationRole } from '@nuxt-customer-portal/core/server/portal'
import { listClientApprovalFeedPage } from '@nuxt-customer-portal/timesheets/server/utils/client-approval-feed'
import { clientApprovalFeedQuerySchema } from '@nuxt-customer-portal/timesheets/server/utils/timesheet-validation'

export default defineEventHandler(async (event) => {
  const { session, organizationId, role } = await requireActiveOrganizationRole(event)
  const isAdmin = role === 'owner' || role === 'admin' || session.user.role === 'admin'
  return listClientApprovalFeedPage(
    organizationId,
    session.user.id,
    isAdmin,
    clientApprovalFeedQuerySchema.parse(getQuery(event))
  )
})
