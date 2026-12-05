<script setup lang="ts">
const { t } = useI18n()
const { data: guides, error: guideError } = await useAsyncData('marketing:guides', () =>
  $fetch<import('../../../../shared/workspace').Guide[], string>('/api/marketing/admin/guides')
)
const route = useRoute()
const router = useRouter()
const archived = computed(() => route.query.status === 'archived')
const { data, search, pending, error, query, setPage } = useMarketingCollection('workflows', () => ({
  status: archived.value ? 'archived' : undefined
}))
const statusFilter = computed(() => [
  {
    key: 'status',
    placeholder: t('marketing.workflowLifecycle.status'),
    items: [
      { value: 'current', label: t('marketing.workflowLifecycle.current') },
      { value: 'archived', label: t('marketing.workflowLifecycle.archived') }
    ]
  }
])
const detailTo = useMarketingRecordLink('workflows')
const { data: options } = await useAsyncData('marketing:options', useMarketing().options)

function setStatus(_key: string, value: string | undefined) {
  return router.replace({
    query: { ...route.query, status: value === 'archived' ? 'archived' : undefined, page: undefined }
  })
}
function clearFilters() {
  return router.replace({ query: { ...route.query, search: undefined, status: undefined, page: undefined } })
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.workflows')"
    icon="i-lucide-workflow"
    :total="data?.total ?? 0"
    :has-extra-items="!archived && !!guides?.some((g) => g.name.toLowerCase().includes(query.search.toLowerCase()))"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search || archived"
    :filters="statusFilter"
    :filter-values="{ status: archived ? 'archived' : 'current' }"
    :empty-title="t('marketing.emptyStates.workflows.title')"
    :empty-description="t('marketing.emptyStates.workflows.description')"
    :first-create-label="t('marketing.emptyStates.workflows.action')"
    :create-label="t('marketing.newWorkflow')"
    :create-to="archived ? undefined : detailTo('new')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @filter="setStatus"
    @clear-filters="clearFilters"
  >
    <template #intro
      ><div class="mb-4 grid gap-3 md:grid-cols-2">
        <NuxtLink class="rounded-xl border border-primary/25 bg-primary/5 p-4" to="/admin/marketing/downloads/new"
          ><UIcon name="i-lucide-book-open" class="mr-2 text-primary" /><b>{{ t('marketing.studio.newGuide') }}</b>
          <p class="mt-1 text-sm text-muted">{{ t('marketing.studio.guideStart') }}</p></NuxtLink
        ><NuxtLink class="rounded-xl border border-default p-4" to="/admin/marketing/workflows/new?start=appointment"
          ><UIcon name="i-lucide-calendar-heart" class="mr-2 text-primary" /><b>{{
            t('marketing.studio.appointmentSeries')
          }}</b>
          <p class="mt-1 text-sm text-muted">{{ t('marketing.studio.appointmentStart') }}</p></NuxtLink
        >
      </div></template
    >
    <MarketingAlert v-if="guideError" color="error" :title="t('marketing.loadFailed')" />
    <MarketingRecordCard
      v-for="g in (archived ? [] : guides)?.filter((g) => g.name.toLowerCase().includes(query.search.toLowerCase()))"
      :key="g.id"
      :to="'/admin/marketing/downloads/' + g.id"
      :title="g.name"
      ><p class="text-sm text-muted">{{ t('marketing.studio.requests', { n: g.requests }) }}</p>
      <template #status
        ><UBadge :color="g.published ? 'success' : 'neutral'">{{
          t(g.published ? 'marketing.studio.active' : 'marketing.workflowDraft')
        }}</UBadge></template
      ></MarketingRecordCard
    >
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <p v-if="!item.draft" class="text-sm text-muted">
        {{ t('marketing.workflowDetails', { revision: item.revision, enrolled: item.enrolled }) }}
      </p>
      <p class="text-sm text-muted">
        {{
          item.kind === 'appointment'
            ? t('marketing.appointmentWorkflow')
            : (options?.purposes.find(({ id }) => id === item.purposeId)?.name ?? t('marketing.purposeUnassigned'))
        }}
      </p>
      <template #status>
        <UBadge color="neutral" variant="subtle">
          {{
            t(
              item.archived
                ? 'marketing.workflowLifecycle.archived'
                : item.draft
                  ? 'marketing.workflowDraft'
                  : item.paused
                    ? 'marketing.paused'
                    : 'marketing.workflowPublished'
            )
          }}
        </UBadge>
      </template>
    </MarketingRecordCard>
  </MarketingList>
</template>
