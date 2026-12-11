import type { PortalFeatureDefinition } from '@nuxt-customer-portal/core/shared/types/feature'

export const luduManagementFeature: PortalFeatureDefinition = {
  id: 'ludu-management',
  navigation: [
    {
      id: 'ludu-management',
      labelKey: 'luduManagement.navigation',
      icon: 'i-lucide-key-round',
      to: '/admin/ludu-management',
      audiences: ['admin'],
      location: 'admin',
      order: 130
    }
  ],
  moduleMenuItems: [
    {
      moduleId: 'admin',
      item: {
        id: 'ludu-management',
        labelKey: 'luduManagement.navigation',
        icon: 'i-lucide-key-round',
        to: '/admin/ludu-management',
        audiences: ['admin'],
        order: 130
      }
    }
  ],
  policy: {
    owner: ['read', 'create', 'rotate', 'revoke'],
    admin: ['read', 'create', 'rotate', 'revoke'],
    member: ['read']
  }
}
