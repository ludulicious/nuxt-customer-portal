export default defineNuxtConfig({
  $meta: { name: 'nuxt-customer-portal-marketing' },
  compatibilityDate: '2025-10-24',
  modules: ['@nuxtjs/i18n'],
  nitro: {
    experimental: { tasks: true },
    scheduledTasks: { '* * * * *': ['marketing:deliver', 'marketing:appointments'] }
  },
  routeRules: {
    '/marketing/**': {
      headers: {
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow'
      }
    },
    '/api/marketing/permission/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/api/marketing/admin/**': { headers: { 'Cache-Control': 'private, no-store' } }
  },
  i18n: {
    locales: [
      { code: 'en', file: 'en.json' },
      { code: 'nl', file: 'nl.json' }
    ]
  }
})
