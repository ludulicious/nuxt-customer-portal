<script setup lang="ts">
const { t } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('workflows')
const detailTo = useMarketingRecordLink('workflows')
const { data: options } = await useAsyncData('marketing:options', useMarketing().options)
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.workflows')"
    icon="i-lucide-workflow"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.workflows.title')"
    :empty-description="t('marketing.emptyStates.workflows.description')"
    :first-create-label="t('marketing.emptyStates.workflows.action')"
    :create-label="t('marketing.newWorkflow')"
    :create-to="detailTo('new')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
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
            t(item.draft ? 'marketing.workflowDraft' : item.paused ? 'marketing.paused' : 'marketing.workflowPublished')
          }}
        </UBadge>
      </template>
    </MarketingRecordCard>
  </MarketingList>
</template>
