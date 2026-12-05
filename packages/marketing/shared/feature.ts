import type { PortalFeatureDefinition } from '@nuxt-customer-portal/core/feature'

export const marketingFeature: PortalFeatureDefinition<'manage'> = {
  id: 'marketing',
  modules: [
    {
      id: 'marketing',
      labelKey: 'marketing.title',
      icon: 'i-lucide-mail',
      to: '/admin/marketing',
      routePrefixes: ['/admin/marketing'],
      audiences: ['providerAdmin'],
      menuItems: [
        {
          id: 'overview',
          icon: 'i-lucide-layout-dashboard',
          labelKey: 'marketing.studio.overview',
          to: '/admin/marketing',
          audiences: ['providerAdmin']
        },
        {
          id: 'broadcasts',
          icon: 'i-lucide-mail',
          labelKey: 'marketing.broadcasts',
          to: '/admin/marketing/broadcasts',
          audiences: ['providerAdmin']
        },
        {
          id: 'workflows',
          icon: 'i-lucide-list-tree',
          labelKey: 'marketing.workflows',
          to: '/admin/marketing/workflows',
          audiences: ['providerAdmin']
        },
        {
          id: 'contacts',
          icon: 'i-lucide-users',
          labelKey: 'marketing.contacts',
          to: '/admin/marketing/contacts',
          audiences: ['providerAdmin']
        },
        {
          id: 'management',
          icon: 'i-lucide-settings-2',
          labelKey: 'marketing.studio.management',
          to: '/admin/marketing/management',
          audiences: ['providerAdmin']
        }
      ]
    }
  ],
  policy: {
    PROVIDER: { owner: ['manage'], admin: ['manage'], member: [] },
    CLIENT: { owner: [], admin: [], member: [] }
  }
}
