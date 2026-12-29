import { eq } from 'drizzle-orm'
import { member } from '../../db/schema/auth-schema'
import { db } from '../../utils/db'
import { defineEventHandler, createError, setResponseHeader } from 'h3'
import { statement } from '@nuxt-customer-portal/core/shared/permissions'
import { auth } from '@nuxt-customer-portal/core/server/utils/auth'
import { getUserPermissions } from '@nuxt-customer-portal/core/server/utils/permissions'
import { organizationImageUrls } from '../../utils/organization-images'
import { isPersonalClient } from '@nuxt-customer-portal/core/server/utils/client-account-policy'

defineRouteMeta({
  openAPI: {
    tags: ['General'],
    operationId: 'generalAuthPermissionsGet',
    summary: 'Get current user permissions',
    description:
      'Get current user permissions. Uses the current authenticated session and enforces the relevant portal permissions.'
  }
})

export default defineEventHandler(async (event) => {
  // Get authenticated user
  const session = await auth.api.getSession({ headers: event.headers })
  if (!session?.user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  type SessionUserWithRole = { role?: string }
  const currentUser = session.user as SessionUserWithRole
  const currentRole = currentUser.role || 'user'

  // Check organization role for both "user" and "admin" roles if activeOrganizationId exists
  // auth.api.getSession() returns { user, session } where session has activeOrganizationId
  type SessionWithOrg = { session?: { activeOrganizationId?: string }; activeOrganizationId?: string }
  const sessionWithOrg = session as SessionWithOrg
  const activeOrganizationId = sessionWithOrg?.session?.activeOrganizationId || sessionWithOrg?.activeOrganizationId

  // Get user permissions using the shared utility
  const {
    permissions: rolePermissions,
    orgRole,
    organization: activeOrganization
  } = await getUserPermissions(session.user.id, currentRole, activeOrganizationId || undefined)

  // Include only this user's memberships. The switcher needs role badges, not member directories.
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const memberships = await db
    .select({ id: member.organizationId, role: member.role })
    .from(member)
    .where(eq(member.userId, session.user.id))

  // Get all permissions for the user
  const permissions: Record<string, boolean> = {}

  // Check each subject and permission combination
  for (const [subject, actions] of Object.entries(statement)) {
    if (Array.isArray(actions)) {
      // Get permissions for this subject from the role
      const rolePermissionsForSubject = rolePermissions[subject] || []

      for (const action of actions) {
        // Check if the role has this permission
        permissions[`${subject}.${action}`] =
          Array.isArray(rolePermissionsForSubject) && rolePermissionsForSubject.includes(action)
      }
    }
  }

  return {
    permissions,
    role: currentRole,
    organizationRole: orgRole || null,
    organizationRoles: Object.fromEntries(memberships.map(({ id, role }) => [id, role])),
    activeOrganization: activeOrganization ? organizationImageUrls(activeOrganization) : null,
    organizationType: activeOrganization?.organizationType ?? null,
    isPersonalClient:
      activeOrganization?.organizationType === 'CLIENT' && (await isPersonalClient(activeOrganization.id))
  }
})
