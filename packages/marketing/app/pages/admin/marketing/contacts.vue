<script setup lang="ts">
import { contactRoleBadgeColor, contactStatusBadgeColor } from '../../../../shared/badge-colors'
import { contactListSchema } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const route = useRoute()
const router = useRouter()
const filterSchema = contactListSchema.pick({ segmentId: true, optIn: true }).catch({})
const filters = computed(() => filterSchema.parse(route.query))
const { search, data, pending, error, query, setPage } = useMarketingCollection('contacts', () => filters.value)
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
      ...(options.value?.segments ?? []).map(({ id, name, color }) => ({
        value: id,
        label: name,
        color: color || 'info'
      }))
    ]
  },
  {
    key: 'optIn',
    placeholder: t('marketing.contactFilters.optIn'),
    items: [
      { value: 'all', label: t('marketing.contactFilters.allOptIns') },
      ...contactListSchema.shape.optIn.unwrap().options.map((value) => ({
        value,
        label: t(`marketing.status.${value}`),
        color: contactStatusBadgeColor(value)
      }))
    ]
  }
])
const detailTo = useMarketingRecordLink('contacts')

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
    :load-error="error || optionsError ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @filter="setFilter"
    @clear-filters="clearFilters"
  >
    <UCard v-for="item in data?.items" :key="item.id">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <NuxtLink :to="detailTo(item.id)" class="min-w-0 flex-1 break-words hover:text-primary">
          <h2 class="font-semibold">{{ item.name || item.email }}</h2>
          <p v-if="item.name" class="text-sm text-muted">{{ item.email }}</p>
        </NuxtLink>
        <div class="flex flex-wrap items-center gap-2">
          <UBadge :color="contactRoleBadgeColor(item)" variant="subtle">{{
            t(item.customer ? 'marketing.customer' : item.client ? 'marketing.client' : 'marketing.prospect')
          }}</UBadge>
          <UBadge :color="contactStatusBadgeColor(item.status)" variant="subtle">{{
            t(`marketing.status.${item.status}`)
          }}</UBadge>
          <UBadge v-if="item.isSelf" color="primary" variant="outline">{{ t('marketing.contactActions.you') }}</UBadge>
          <UDropdownMenu
            :items="[
              { label: t('marketing.openDetails'), icon: 'i-lucide-external-link', to: detailTo(item.id) },
              {
                label: t('marketing.contactActions.edit'),
                icon: 'i-lucide-pencil',
                disabled: item.isSelf,
                to: detailTo(item.id, true)
              }
            ]"
            :content="{ align: 'end' }"
          >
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
  </MarketingList>
</template>
