<script setup lang="ts">
const { t } = useI18n()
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
