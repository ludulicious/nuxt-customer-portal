import type { PortalFeatureDefinition } from '@nuxt-customer-portal/core/feature'

export const marketingFeature: PortalFeatureDefinition<'manage'> = {
  id: 'marketing',
  modules: [
    {
      id: 'marketing',
      labelKey: 'marketing.title',
      icon: 'i-lucide-mail',
      to: '/admin/marketing/contacts',
      routePrefixes: ['/admin/marketing'],
      audiences: ['providerAdmin'],
      menuItems: [
        {
          id: 'contacts',
          icon: 'i-lucide-users',
          labelKey: 'marketing.contacts',
          to: '/admin/marketing/contacts',
          audiences: ['providerAdmin']
        },
        {
          id: 'segments',
          icon: 'i-lucide-tags',
          labelKey: 'marketing.segments',
          to: '/admin/marketing/segments',
          audiences: ['providerAdmin']
        },
        {
          id: 'signup-forms',
          icon: 'i-lucide-list-checks',
          labelKey: 'marketing.signup.forms',
          to: '/admin/marketing/signup-forms',
          audiences: ['providerAdmin']
        },
        {
          id: 'purposes',
          icon: 'i-lucide-shield-check',
          labelKey: 'marketing.purposes',
          to: '/admin/marketing/purposes',
          audiences: ['providerAdmin']
        },
        {
          id: 'emails',
          icon: 'i-lucide-file-text',
          labelKey: 'marketing.emails',
          to: '/admin/marketing/emails',
          audiences: ['providerAdmin']
        },
        {
          id: 'workflows',
          icon: 'i-lucide-workflow',
          labelKey: 'marketing.workflows',
          to: '/admin/marketing/workflows',
          audiences: ['providerAdmin']
        },
        {
          id: 'broadcasts',
          icon: 'i-lucide-send',
          labelKey: 'marketing.broadcasts',
          to: '/admin/marketing/broadcasts',
          audiences: ['providerAdmin']
        },
        {
          id: 'deliveries',
          icon: 'i-lucide-inbox',
          labelKey: 'marketing.deliveries',
          to: '/admin/marketing/deliveries',
          audiences: ['providerAdmin']
        },
        {
          id: 'settings',
          icon: 'i-lucide-settings-2',
          labelKey: 'marketing.workspaceSettings',
          to: '/admin/marketing/settings',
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
