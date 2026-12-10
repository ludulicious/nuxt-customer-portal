<script setup lang="ts">
import type { Purpose } from '../../../../shared/types'
import { purposeListSchema } from '../../../../shared/validation'

const { t, locale } = useI18n()
const language = computed(() => (locale.value === 'nl' ? 'nl' : 'en'))
const api = useMarketing()
const route = useRoute()
const router = useRouter()
const routeQuerySchema = purposeListSchema.catch({ search: '', page: 1, sortBy: 'name', sortDir: 'asc' })
const query = computed(() => routeQuerySchema.parse(route.query))
const search = ref(query.value.search)
const filters = computed(() => ({
  search: query.value.search,
  sortBy: query.value.sortBy,
  sortDir: query.value.sortDir
}))
const resource = usePaginatedResource<Purpose, typeof filters.value>({
  getKey: (purpose) => purpose.id,
  async fetchPage({ filters, page, pageSize, signal }) {
    const response = await api.purposes({ ...filters, page }, signal)
    return {
      items: response.items,
      pagination: {
        total: response.total,
        page: response.page,
        pageSize,
        pageCount: Math.ceil(response.total / pageSize)
      }
    }
  }
})
const { items, pagination, pending, error, firstLoadedPage, lastLoadedPage, hasNextPage, hasPreviousPage } = resource
const reload = () => resource.loadPage(filters.value, { page: query.value.page })
const setPage = (page: number) => router.replace({ query: { ...route.query, page: page === 1 ? undefined : page } })
const setFilter = (key: string, value?: string) =>
  router.replace({ query: { ...route.query, [key]: value, page: undefined } })
watch(
  () => query.value.search,
  (value) => {
    search.value = value
  }
)
watch(
  () => [query.value.search, query.value.sortBy, query.value.sortDir, query.value.page] as const,
  (value, previousValue) => {
    const changed = value.slice(0, 3).some((entry, index) => entry !== previousValue[index])
    if (changed || value[3] < firstLoadedPage.value || value[3] > lastLoadedPage.value) {
      void reload()
    }
  }
)
watchDebounced(
  search,
  (value) => {
    if (value.trim() !== query.value.search) {
      void setFilter('search', value.trim() || undefined)
    }
  },
  { debounce: 250 }
)
const previous = useTemplateRef<HTMLElement>('previous')
const next = useTemplateRef<HTMLElement>('next')
const scrollContainer = computed(
  () => (previous.value ?? next.value)?.closest<HTMLElement>('[data-products-scroll]') ?? null
)
useAutoPagination({
  sentinel: previous,
  scrollContainer,
  canLoadMore: hasPreviousPage,
  loading: pending,
  async loadMore() {
    const scroll = scrollContainer.value
    const height = scroll?.scrollHeight ?? 0
    await resource.loadPreviousPage()
    await nextTick()
    if (scroll) {
      scroll.scrollTop += scroll.scrollHeight - height
    }
  },
  rootMargin: '240px 0px 0px'
})
useAutoPagination({
  sentinel: next,
  scrollContainer,
  canLoadMore: hasNextPage,
  loading: pending,
  loadMore: () => resource.loadNextPage()
})
await reload()
const detailTo = useMarketingRecordLink('purposes')
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.purposes')"
    :description="t('marketing.purposesHelp')"
    icon="i-lucide-shield-check"
    :total="pagination.total"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.purposes.title')"
    :empty-description="t('marketing.emptyStates.purposes.description')"
    :first-create-label="t('marketing.emptyStates.purposes.action')"
    :create-label="t('marketing.newPurpose')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    :sort-options="[
      { value: 'name', label: t('marketing.name') },
      { value: 'createdAt', label: t('marketing.purposeCreated') }
    ]"
    :sort-by="query.sortBy"
    :sort-dir="query.sortDir"
    :create-to="detailTo('new')"
    @sort="setFilter('sortBy', $event === 'name' ? undefined : $event)"
    @toggle-direction="setFilter('sortDir', query.sortDir === 'asc' ? 'desc' : undefined)"
    @page="setPage"
  >
    <div v-if="hasPreviousPage" ref="previous" class="h-px" aria-hidden="true" />
    <MarketingRecordCard v-for="purpose in items" :key="purpose.id" :to="detailTo(purpose.id)" :title="purpose.name">
      <p class="text-sm text-muted">
        {{ purpose.label[language] || t('marketing.translationMissing') }}
      </p>
      <template #status>
        <MarketingColorBadge
          :label="t('marketing.studio.subscriptions', { confirmed: purpose.confirmed, pending: purpose.pending })"
          :color="purpose.color"
          fallback="primary"
        />
      </template>
    </MarketingRecordCard>
    <div v-if="hasNextPage" ref="next" class="h-px" aria-hidden="true" />
  </MarketingList>
</template>
