<script setup lang="ts">
import { workflowStatusBadgeColor } from '../../../../shared/badge-colors'
import type { SequenceSummary } from '../../../../shared/types'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const archived = computed(() => route.query.status === 'archived')
const { data, search, pending, error, query, setPage } = useMarketingCollection('sequences', () => ({
  status: archived.value ? 'archived' : undefined
}))
const statusFilter = computed(() => [
  {
    key: 'status',
    placeholder: t('marketing.workflowLifecycle.status'),
    items: [
      {
        value: 'current',
        label: t('marketing.workflowLifecycle.current'),
        color: workflowStatusBadgeColor('published')
      },
      {
        value: 'archived',
        label: t('marketing.workflowLifecycle.archived'),
        color: workflowStatusBadgeColor('archived')
      }
    ]
  }
])
const detailTo = useMarketingRecordLink('workflows')
const sections = computed(() => {
  const newFlow = detailTo('new')
  const groups = [
    {
      kind: 'guide',
      title: t('marketing.studio.downloadSequences'),
      description: t('marketing.studio.guideStart'),
      action: t('marketing.studio.createDownload'),
      icon: 'i-lucide-book-open',
      to: '/admin/marketing/downloads/new'
    },
    {
      kind: 'appointment',
      title: t('marketing.studio.appointmentSeries'),
      description: t('marketing.studio.appointmentStart'),
      action: t('marketing.studio.createAppointment'),
      icon: 'i-lucide-calendar-heart',
      to: { ...newFlow, query: { ...newFlow.query, start: 'appointment' } }
    },
    {
      kind: 'checkout',
      title: t('marketing.studio.subscriptionSeries'),
      action: t('marketing.studio.createSubscription'),
      icon: 'i-lucide-mail',
      to: newFlow
    }
  ] as const
  return groups
    .map((group) => ({ ...group, items: (data.value?.items ?? []).filter((item) => item.section === group.kind) }))
    .filter(
      (group) => group.items.length || (!query.value.search && !archived.value && data.value && query.value.page === 1)
    )
})
const statusLabels = {
  draft: 'marketing.workflowDraft',
  published: 'marketing.workflowPublished',
  paused: 'marketing.paused',
  archived: 'marketing.workflowLifecycle.archived'
} satisfies Record<SequenceSummary['status'], string>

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
    :has-extra-items="sections.length > 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search || archived"
    :filters="statusFilter"
    :filter-values="{ status: archived ? 'archived' : 'current' }"
    :empty-title="t('marketing.emptyStates.workflows.title')"
    :empty-description="t('marketing.emptyStates.workflows.description')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @filter="setStatus"
    @clear-filters="clearFilters"
  >
    <section
      v-for="group in sections"
      :key="group.kind"
      :aria-labelledby="'sequences-' + group.kind"
      class="mb-7 space-y-3"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 :id="'sequences-' + group.kind" class="flex items-center gap-2 text-lg font-semibold">
          <UIcon :name="group.icon" class="size-5 text-primary" aria-hidden="true" />
          {{ group.title }}
        </h2>
        <UButton v-if="!archived" icon="i-lucide-plus" variant="outline" color="neutral" size="sm" :to="group.to">
          {{ group.action }}
        </UButton>
      </div>
      <p v-if="'description' in group && !group.items.length" class="text-sm text-muted">
        {{ group.description }}
      </p>
      <MarketingRecordCard
        v-for="item in group.items"
        :key="item.id"
        heading-tag="h3"
        :to="item.kind === 'guide' ? '/admin/marketing/downloads/' + item.id : detailTo(item.id)"
        :title="item.name"
      >
        <p v-if="item.kind === 'guide'" class="text-sm text-muted">
          {{ t('marketing.studio.requests', { n: item.count }) }}
        </p>
        <p v-else-if="item.status !== 'draft'" class="text-sm text-muted">
          {{ t('marketing.workflowDetails', { revision: item.revision, enrolled: item.count }, item.count) }}
        </p>
        <div v-if="item.kind === 'checkout'" class="mt-1">
          <MarketingColorBadge
            v-if="item.purpose"
            :label="item.purpose"
            :color="item.purposeColor"
            fallback="primary"
          />
          <p v-else class="text-sm text-muted">{{ t('marketing.purposeUnassigned') }}</p>
        </div>
        <template #status>
          <UBadge
            :color="workflowStatusBadgeColor(item.status)"
            :variant="item.status === 'archived' ? 'outline' : 'subtle'"
          >
            {{
              t(
                item.kind === 'guide' && item.status === 'published'
                  ? 'marketing.studio.active'
                  : statusLabels[item.status]
              )
            }}
          </UBadge>
        </template>
      </MarketingRecordCard>
    </section>
  </MarketingList>
</template>
