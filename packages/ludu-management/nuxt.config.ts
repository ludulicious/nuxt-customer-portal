export default defineNuxtConfig({
  $meta: { name: 'nuxt-customer-portal-ludu-management' },
  modules: ['@nuxtjs/i18n'],
  runtimeConfig: {
    luduManagement: {
      enabled: false,
      baseUrl: '',
      adminApiKey: ''
    },
    public: {
      luduManagement: {
        enabled: false
      }
    }
  },
  i18n: {
    defaultLocale: 'en',
    strategy: 'no_prefix',
    locales: [
      { code: 'en', file: 'en.json' },
      { code: 'nl', file: 'nl.json' }
    ]
  }
})
