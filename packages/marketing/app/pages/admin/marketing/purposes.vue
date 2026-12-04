<script setup lang="ts">
import type { Purpose } from '../../../../shared/types'
import { purposeListSchema, type PurposeInput } from '../../../../shared/validation'

const { t, locale } = useI18n()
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
const { data: settings, error: settingsError } = await useAsyncData('marketing:email-settings', api.emailSettings)
const { data: emailOptions, error: emailOptionsError } = await useAsyncData('marketing:email-options', api.emailOptions)
const invitationEmails = computed(() => (emailOptions.value ?? []).filter(({ kind }) => kind === 'topic-invitation'))
const editing = shallowRef<Purpose | null>()
const busy = ref(false)
const failure = ref('')
const fieldError = ref<'name' | 'invitationEmailId'>()
watch(items, (visible) => {
  if (editing.value && !visible.some((purpose) => purpose.id === editing.value?.id)) {
    editing.value = undefined
  }
})

function edit(purpose: Purpose | null) {
  editing.value = purpose && purpose.id === editing.value?.id ? undefined : purpose
  failure.value = ''
  fieldError.value = undefined
}

async function save(input: PurposeInput) {
  busy.value = true
  failure.value = ''
  fieldError.value = undefined
  try {
    await api.savePurpose(input, editing.value?.id)
    editing.value = undefined
    await Promise.all([reload(), refreshNuxtData('marketing:options')])
  } catch (error) {
    const cause = error as { data?: { data?: { code?: string } } }
    switch (cause.data?.data?.code) {
      case 'DUPLICATE_PURPOSE':
        fieldError.value = 'name'
        break
      case 'INVALID_INVITATION_EMAIL':
        fieldError.value = 'invitationEmailId'
        break
      default:
        failure.value = t('marketing.saveFailed')
    }
  } finally {
    busy.value = false
  }
}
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
    :first-create-label="settings && emailOptions ? t('marketing.emptyStates.purposes.action') : undefined"
    :create-label="settings && emailOptions ? t('marketing.newPurpose') : undefined"
    :editing="editing !== undefined"
    :load-error="error || settingsError || emailOptionsError ? t('marketing.loadFailed') : undefined"
    :action-error="failure"
    :sort-options="[
      { value: 'name', label: t('marketing.name') },
      { value: 'createdAt', label: t('marketing.purposeCreated') }
    ]"
    :sort-by="query.sortBy"
    :sort-dir="query.sortDir"
    @sort="setFilter('sortBy', $event === 'name' ? undefined : $event)"
    @toggle-direction="setFilter('sortDir', query.sortDir === 'asc' ? 'desc' : undefined)"
    @page="setPage"
    @create="edit(null)"
  >
    <div v-if="hasPreviousPage" ref="previous" class="h-px" aria-hidden="true" />
    <MarketingPurposeFields
      v-if="editing === null && settings && emailOptions"
      :purpose="null"
      :settings="settings"
      :busy="busy"
      :field-error="fieldError"
      :invitation-emails="invitationEmails"
      @save="save"
      @cancel="editing = undefined"
    />
    <template v-for="purpose in items" :key="purpose.id">
      <UCard
        role="button"
        tabindex="0"
        class="cursor-pointer"
        :aria-expanded="editing?.id === purpose.id"
        @click="!busy && edit(purpose)"
        @keydown.enter.self.prevent="!busy && edit(purpose)"
        @keydown.space.self.prevent="!busy && edit(purpose)"
      >
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h2 class="break-words font-semibold">{{ purpose.name }}</h2>
            <p class="text-sm text-muted">
              {{ locale === 'nl' ? purpose.label.nl || purpose.label.en : purpose.label.en || purpose.label.nl }}
            </p>
          </div>
          <UIcon name="i-lucide-pencil" class="size-4 shrink-0 text-muted" aria-hidden="true" />
        </div>
      </UCard>
      <MarketingPurposeFields
        v-if="editing?.id === purpose.id && settings && emailOptions"
        :key="purpose.id + '-editor'"
        :purpose="editing"
        :settings="settings"
        :busy="busy"
        :field-error="fieldError"
        :invitation-emails="invitationEmails"
        @save="save"
        @cancel="editing = undefined"
      />
    </template>
    <div v-if="hasNextPage" ref="next" class="h-px" aria-hidden="true" />
  </MarketingList>
</template>
