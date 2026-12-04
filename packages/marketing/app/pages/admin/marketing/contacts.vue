<script setup lang="ts">
import type { Contact, ContactAction } from '../../../../shared/types'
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
const selected = shallowRef<Contact & { isSelf: boolean }>()
const action = ref<ContactAction>('edit')
const contact = computed(() => data.value?.items.find(({ id }) => id === selected.value?.id) ?? selected.value)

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

function openActions(item: Contact & { isSelf: boolean }, nextAction: ContactAction) {
  selected.value = item
  action.value = nextAction
  actionsOpen.value = true
}

function actionItems(item: Contact & { isSelf: boolean }) {
  return [
    [
      {
        label: t('marketing.contactActions.edit'),
        icon: 'i-lucide-pencil',
        disabled: item.isSelf,
        onSelect: () => openActions(item, 'edit')
      },
      {
        label: t('marketing.invitation.action'),
        icon: 'i-lucide-mail-plus',
        disabled: item.isSelf,
        onSelect: () => openActions(item, 'invite')
      },
      {
        label: t('marketing.startWorkflow'),
        icon: 'i-lucide-workflow',
        disabled: item.isSelf,
        onSelect: () => openActions(item, 'enroll')
      }
    ],
    [
      {
        label: t('marketing.contactActions.history'),
        icon: 'i-lucide-history',
        onSelect: () => openActions(item, 'history')
      },
      {
        label: t('marketing.contactActions.progress'),
        icon: 'i-lucide-list-checks',
        onSelect: () => openActions(item, 'progress')
      }
    ]
  ]
}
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
          <UBadge v-if="item.isSelf" color="neutral" variant="subtle">{{ t('marketing.contactActions.you') }}</UBadge>
          <UDropdownMenu :items="actionItems(item)" :content="{ align: 'end' }">
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-ellipsis-vertical"
              :aria-label="t('marketing.contactActions.forContact', { name: item.name || item.email })"
            />
          </UDropdownMenu>
        </div>
      </div>
    </UCard>
    <MarketingContactActions
      v-if="actionsOpen && contact"
      v-model:open="actionsOpen"
      :contact="contact"
      :action="action"
      :options="options"
      :options-error="!!optionsError"
      :refresh="refresh"
    />
  </MarketingList>
</template>
