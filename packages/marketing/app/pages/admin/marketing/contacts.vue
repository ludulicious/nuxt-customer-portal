<script setup lang="ts">
import type { Contact } from '../../../../shared/types'
import { contactListSchema } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const route = useRoute()
const router = useRouter()
const filterSchema = contactListSchema.pick({ segmentId: true, optIn: true }).catch({})
const filters = computed(() => filterSchema.parse(route.query))
const { search, data, pending, error, query, refresh, setPage } = useMarketingCollection(
  'contacts',
  () => filters.value
)
const { data: options, error: optionsError } = await useAsyncData('marketing:options', api.options)
const filterValues = computed(() => ({
  segmentId: filters.value.segmentId ?? 'all',
  optIn: filters.value.optIn ?? 'all'
}))
const filterOptions = computed(() => [
  {
    key: 'segmentId',
    placeholder: t('marketing.segment'),
    items: [
      { value: 'all', label: t('marketing.contactFilters.allSegments') },
      ...(options.value?.segments ?? []).map(({ id, name }) => ({ value: id, label: name }))
    ]
  },
  {
    key: 'optIn',
    placeholder: t('marketing.contactFilters.optIn'),
    items: [
      { value: 'all', label: t('marketing.contactFilters.allOptIns') },
      ...contactListSchema.shape.optIn.unwrap().options.map((value) => ({
        value,
        label: t(`marketing.status.${value}`)
      }))
    ]
  }
])
const actionsOpen = ref(false)
const selected = shallowRef<Contact>()
const contact = computed(() => data.value?.items.find(({ id }) => id === selected.value?.id) ?? selected.value)
let actionsTrigger: EventTarget | null = null

function setFilter(key: string, value: string | undefined) {
  const search = query.value.search || undefined
  const filter = value === 'all' ? undefined : value
  return router.replace({ query: { ...route.query, search, [key]: filter, page: undefined } })
}

function clearFilters() {
  search.value = ''
  return router.replace({
    query: { ...route.query, search: undefined, segmentId: undefined, optIn: undefined, page: undefined }
  })
}

function openActions(item: Contact, event: MouseEvent) {
  selected.value = item
  actionsTrigger = event.currentTarget
  actionsOpen.value = true
}

watch(actionsOpen, async (open) => {
  if (!open) {
    await nextTick()
    if (actionsTrigger instanceof HTMLElement) {
      actionsTrigger.focus()
    }
  }
})
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.contacts')"
    icon="i-lucide-users"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!(query.search || filters.segmentId || filters.optIn)"
    :filters="filterOptions"
    :filter-values="filterValues"
    :empty-title="t('marketing.emptyStates.contacts.title')"
    :empty-description="t('marketing.emptyStates.contacts.description')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @filter="setFilter"
    @clear-filters="clearFilters"
  >
    <UCard v-for="item in data?.items" :key="item.id">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0 break-words">
          <h2 class="font-semibold">{{ item.name || item.email }}</h2>
          <p v-if="item.name" class="text-sm text-muted">{{ item.email }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <UBadge color="neutral" variant="subtle">{{
            t(item.customer ? 'marketing.customer' : item.client ? 'marketing.client' : 'marketing.prospect')
          }}</UBadge>
          <UBadge color="neutral" variant="subtle">{{ t(`marketing.status.${item.status}`) }}</UBadge>
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            leading-icon="i-lucide-ellipsis"
            aria-haspopup="dialog"
            :aria-label="t('marketing.contactActions.forContact', { name: item.name || item.email })"
            @click="openActions(item, $event)"
          >
            {{ t('marketing.contactActions.label') }}
          </UButton>
        </div>
      </div>
    </UCard>
    <MarketingContactActions
      v-if="actionsOpen && contact"
      v-model:open="actionsOpen"
      :contact="contact"
      :options="options"
      :options-error="!!optionsError"
      :refresh="refresh"
    />
  </MarketingList>
</template>
