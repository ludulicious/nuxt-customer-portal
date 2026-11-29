export default {
  id: 'marketing',
  source: '@nuxt-customer-portal/marketing',
  dependsOn: ['core', 'ui', 'products'],
  schema: './server/db/schema/marketing.ts',
  migrations: './migrations'
}
