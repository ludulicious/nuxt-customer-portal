import type { Broadcast, Contact, Delivery, MarketingPage, Segment, Sender, Workflow } from '../../shared/types'
import type { BroadcastInput, SenderInput, WorkflowInput } from '../../shared/validation'
import type { CheckoutMarketingOptions } from '@nuxt-customer-portal/products/shared/checkout-forms'

type Resource = {
  contacts: Contact
  segments: Segment
  workflows: Workflow
  broadcasts: Broadcast
  deliveries: Delivery
}
const path = '/api/marketing/admin'
export const useMarketing = () => ({
  list: <Key extends keyof Resource>(resource: Key, query: { search: string; page: number }) =>
    $fetch<MarketingPage<Resource[Key]>, string>(`${path}/${resource}`, { query }),
  options: () => $fetch<CheckoutMarketingOptions, string>(`${path}/options`),
  settings: () => $fetch<Sender, string>(`${path}/settings`),
  saveSettings: (body: SenderInput) => $fetch<Sender, string>(`${path}/settings`, { method: 'PUT', body }),
  saveSegment: (name: string, id?: string) =>
    $fetch<Segment, string>(id ? `${path}/segments/${id}` : `${path}/segments`, {
      method: id ? 'PUT' : 'POST',
      body: { name }
    }),
  membership: (id: string, contactId: string, add: boolean) =>
    $fetch<unknown, string>(`${path}/segments/${id}/membership`, { method: 'POST', body: { contactId, add } }),
  enroll: (id: string, contactId: string) =>
    $fetch<{ enrolled: boolean }, string>(`${path}/workflows/${id}/enroll`, { method: 'POST', body: { contactId } }),
  saveWorkflow: (body: WorkflowInput, id?: string) =>
    $fetch<Workflow, string>(id ? `${path}/workflows/${id}` : `${path}/workflows`, {
      method: id ? 'PUT' : 'POST',
      body
    }),
  pauseWorkflow: (id: string, paused: boolean) =>
    $fetch<unknown, string>(`${path}/workflows/${id}/pause`, { method: 'POST', body: { paused } }),
  previewBroadcast: (body: BroadcastInput) =>
    $fetch<{ count: number }, string>(`${path}/preview`, { method: 'POST', body }),
  sendBroadcast: (body: BroadcastInput & { expectedCount: number; requestId: string }) =>
    $fetch<{ id: string; recipients: number }, string>(`${path}/broadcasts`, { method: 'POST', body })
})

export function useMarketingCollection<Key extends keyof Resource>(resource: Key) {
  const api = useMarketing()
  const route = useRoute()
  const router = useRouter()
  const query = computed(() => ({
    search: typeof route.query.search === 'string' ? route.query.search.slice(0, 120) : '',
    page: Math.max(1, Number(route.query.page) || 1)
  }))
  const search = ref(query.value.search)
  watch(
    () => query.value.search,
    (value) => {
      search.value = value
    }
  )
  watchDebounced(
    search,
    (value) => {
      if (value.trim() !== query.value.search) {
        void router.replace({ query: { ...route.query, search: value.trim() || undefined, page: undefined } })
      }
    },
    { debounce: 250 }
  )
  const result = useAsyncData(`marketing:${resource}`, () => api.list(resource, query.value), { watch: [query] })
  const setPage = (page: number) => router.replace({ query: { ...route.query, page: page === 1 ? undefined : page } })
  const { data, pending, error, refresh } = result
  return { data, pending, error, refresh, search, setPage, query }
}
