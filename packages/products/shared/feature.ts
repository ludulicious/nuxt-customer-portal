import { subscriptionNotice } from './subscription-trial'
import type { PortalFeatureDefinition } from '@nuxt-customer-portal/core/shared/types/feature'
import { purchaseConfirmationEmail, storeOrderNotificationEmail } from './emails'

export const productsFeature: PortalFeatureDefinition<'manage' | 'read'> = {
  id: 'products',
  emails: [subscriptionNotice, purchaseConfirmationEmail, storeOrderNotificationEmail],
  apiScopes: [
    {
      id: 'products.media',
      action: 'read',
      labelKey: 'products.media.readScope',
      descriptionKey: 'products.media.readScopeHelp'
    },
    {
      id: 'products.media',
      action: 'manage',
      labelKey: 'products.media.manageScope',
      descriptionKey: 'products.media.manageScopeHelp'
    },
    {
      id: 'products.catalog',
      action: 'read',
      labelKey: 'products.catalogReadScope',
      descriptionKey: 'products.catalogReadScopeHelp'
    },
    {
      id: 'products.drafts',
      action: 'read',
      labelKey: 'products.draftsReadScope',
      descriptionKey: 'products.draftsReadScopeHelp'
    }
  ],
  modules: [
    {
      id: 'products',
      labelKey: 'products.store',
      icon: 'i-lucide-shopping-bag',
      to: '/admin/products/overview',
      routePrefixes: ['/admin/products'],
      audiences: ['providerAdmin'],
      menuItems: [
        {
          id: 'store-overview',
          icon: 'i-lucide-layout-dashboard',
          labelKey: 'products.storeOverview.menu',
          to: '/admin/products/overview',
          audiences: ['providerAdmin'],
          exact: true
        },
        {
          id: 'catalog',
          icon: 'i-lucide-shopping-bag',
          labelKey: 'products.catalog',
          to: '/admin/products',
          audiences: ['providerAdmin'],
          exact: true
        },
        {
          id: 'categories',
          icon: 'i-lucide-tags',
          labelKey: 'products.categories',
          to: '/admin/products/categories',
          audiences: ['providerAdmin']
        },
        {
          id: 'media',
          icon: 'i-lucide-images',
          labelKey: 'products.media.library',
          to: '/admin/products/media',
          audiences: ['providerAdmin']
        },
        {
          id: 'subscriptions-admin',
          icon: 'i-lucide-repeat',
          labelKey: 'products.subscriptions',
          to: '/admin/products/subscriptions',
          audiences: ['providerAdmin']
        },
        {
          id: 'orders',
          icon: 'i-lucide-receipt-text',
          labelKey: 'products.orders',
          to: '/admin/products/orders',
          audiences: ['providerAdmin']
        },
        {
          id: 'store-texts',
          icon: 'i-lucide-message-square-heart',
          labelKey: 'products.storeTexts',
          to: '/admin/products/texts',
          audiences: ['providerAdmin']
        },
        {
          id: 'checkout-forms',
          icon: 'i-lucide-list-checks',
          labelKey: 'products.checkoutForms.title',
          to: '/admin/products/checkout-forms',
          audiences: ['providerAdmin']
        },
        {
          id: 'store-settings',
          icon: 'i-lucide-settings-2',
          labelKey: 'products.settings',
          to: '/admin/products/settings',
          audiences: ['providerAdmin']
        }
      ]
    },
    {
      id: 'purchases',
      labelKey: 'products.purchasesModule',
      icon: 'i-lucide-library',
      to: '/purchases',
      routePrefixes: ['/purchases', '/invoices', '/subscriptions'],
      audiences: ['clientAuthenticated'],
      menuItems: [
        {
          id: 'subscriptions',
          labelKey: 'products.subscriptions',
          icon: 'i-lucide-repeat',
          to: '/subscriptions',
          audiences: ['clientAdmin']
        },
        {
          id: 'purchases',
          icon: 'i-lucide-library',
          labelKey: 'products.purchases',
          to: '/purchases',
          audiences: ['clientAuthenticated'],
          exact: true
        }
      ]
    }
  ],
  policy: {
    PROVIDER: { owner: ['manage', 'read'], admin: ['manage', 'read'], member: ['read'] },
    CLIENT: { owner: ['read'], admin: ['read'], member: ['read'] }
  }
}
