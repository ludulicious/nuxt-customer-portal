import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { computed, ref } from 'vue'

test('Ludu Services pages await initial data in setup', async () => {
  for (const [directory, pages, loader] of [
    ['admin/ludu-management', ['index', 'services', 'applications', 'credentials'], 'loadPage'],
    ['ludu-services', ['applications', 'credentials'], 'loadClientState']
  ] as const) {
    for (const page of pages) {
      const file = new URL(`../app/pages/${directory}/${page}.vue`, import.meta.url)
      const source = await readFile(file, 'utf8')
      assert.doesNotMatch(source, /on(Before)?Mounted\(/, file.pathname)
      assert.ok(source.includes(`\nawait ${loader}('${page === 'index' ? 'overview' : page}'`), file.pathname)
    }
  }
})

test('overview waits for both requests and only publishes complete service counts', async () => {
  const requests: string[] = []
  const services = Promise.withResolvers<unknown>()
  Object.assign(globalThis, {
    computed,
    ref,
    useI18n: () => ({}),
    useRuntimeConfig: () => ({ public: { luduManagement: { enabled: true } } }),
    useToast: () => ({}),
    $fetch: async (url: string) => {
      requests.push(url)
      return url.endsWith('/services') ? services.promise : { tenants: [{ tenantId: 'tenant' }] }
    }
  })
  const { useLuduManagement } = await import('../app/composables/useLuduManagement')
  const state = useLuduManagement()
  const pending = state.loadPage('overview')
  assert.deepEqual(requests, ['/api/ludu-management/tenants', '/api/ludu-management/services'])
  assert.equal(state.hasLoaded.value, false)
  services.resolve({ services: [{ isHealthy: true }, { isHealthy: false }] })
  await pending
  assert.equal(requests.length, 2)
  assert.equal(state.hasLoaded.value, true)
  assert.equal(state.tenants.value.length, 1)
  assert.equal(state.healthyServiceCount.value, 1)
  assert.equal(state.services.value.length, 2)
})
