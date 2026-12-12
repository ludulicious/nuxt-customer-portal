import type { PortalFeatureDefinition } from '@nuxt-customer-portal/core/shared/types/feature'

export const luduManagementFeature: PortalFeatureDefinition = {
  id: 'ludu-management',
  modules: [
    {
      id: 'ludu-management',
      labelKey: 'luduManagement.navigation',
      icon: 'i-lucide-layers',
      to: '/admin/ludu-management',
      routePrefixes: ['/admin/ludu-management'],
      audiences: ['admin'],
      order: 85,
      menuItems: [
        {
          id: 'overview',
          labelKey: 'luduManagement.menu.overview',
          icon: 'i-lucide-building-2',
          to: '/admin/ludu-management',
          audiences: ['admin'],
          exact: true,
          order: 10
        },
        {
          id: 'applications',
          labelKey: 'luduManagement.menu.applications',
          icon: 'i-lucide-globe',
          to: '/admin/ludu-management/applications',
          audiences: ['admin'],
          order: 15
        },
        {
          id: 'services',
          labelKey: 'luduManagement.menu.services',
          icon: 'i-lucide-server',
          to: '/admin/ludu-management/services',
          audiences: ['admin'],
          order: 20
        },
        {
          id: 'credentials',
          labelKey: 'luduManagement.menu.credentials',
          icon: 'i-lucide-key-round',
          to: '/admin/ludu-management/credentials',
          audiences: ['admin'],
          order: 30
        }
      ]
    }
  ],
  policy: {
    owner: ['read', 'create', 'rotate', 'revoke'],
    admin: ['read', 'create', 'rotate', 'revoke'],
    member: ['read']
  }
}
