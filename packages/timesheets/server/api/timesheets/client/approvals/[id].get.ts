import { requireActiveOrganizationRole } from '@nuxt-customer-portal/core/server/portal'
import { getClientApprovalFeedItem } from '@nuxt-customer-portal/timesheets/server/utils/client-approval-feed'

export default defineEventHandler(async (event) => {
  const { session, organizationId, role } = await requireActiveOrganizationRole(event)
  const isAdmin = role === 'owner' || role === 'admin' || session.user.role === 'admin'
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 404, message: 'Timesheet approval not found' })
  }
  const item = await getClientApprovalFeedItem(organizationId, session.user.id, isAdmin, id)
  if (!item) {
    throw createError({ statusCode: 404, message: 'Timesheet approval not found' })
  }
  return item
})
