<script setup lang="ts">
const { t, locale } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('broadcasts')
const { data: drafts, error: draftError } = await useAsyncData('marketing:drafts', () =>
  $fetch<import('../../../../shared/workspace').MailingDraft[], string>('/api/marketing/admin/drafts')
)
const matchingDrafts = computed(
  () => drafts.value?.filter((d) => d.content.name.toLowerCase().includes(query.value.search.toLowerCase())) ?? []
)
const detailTo = useMarketingRecordLink('broadcasts')
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.broadcasts')"
    icon="i-lucide-send"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.broadcasts.title')"
    :empty-description="t('marketing.emptyStates.broadcasts.description')"
    :first-create-label="t('marketing.emptyStates.broadcasts.action')"
    :create-label="t('marketing.newBroadcast')"
    create-to="/admin/marketing/mailings/new"
    :has-extra-items="!!matchingDrafts.length"
    :extra-count="matchingDrafts.length"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <template #intro
      ><div class="mb-4 flex items-center justify-between">
        <p class="text-sm text-muted">{{ t('marketing.studio.mailHelp') }}</p>
        <UButton
          v-if="!data?.total && !query.search"
          size="sm"
          icon="i-lucide-plus"
          to="/admin/marketing/mailings/new"
          >{{ t('marketing.newBroadcast') }}</UButton
        >
      </div></template
    >
    <MarketingAlert v-if="draftError" color="error" :title="t('marketing.loadFailed')" />
    <MarketingRecordCard
      v-for="d in matchingDrafts"
      :key="d.id"
      :to="'/admin/marketing/mailings/' + d.id"
      :title="d.content.name || t('marketing.studio.untitled')"
      ><p class="text-sm text-muted">
        {{ t('marketing.studio.edited', { date: new Date(d.updatedAt).toLocaleDateString(locale) }) }}
      </p>
      <template #status
        ><UBadge color="info" variant="subtle">{{ t('marketing.workflowDraft') }}</UBadge></template
      ></MarketingRecordCard
    >
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
        <MarketingColorBadge v-if="item.segment" :label="item.segment" :color="item.segmentColor" fallback="info" />
        <span v-else>{{ t('marketing.studio.allSubscribed') }}</span>
        <MarketingColorBadge v-if="item.purpose" :label="item.purpose" :color="item.purposeColor" fallback="primary" />
        <span
          >{{ t('marketing.recipientCount', item.recipients) }} ·
          {{ new Date(item.createdAt).toLocaleDateString(locale) }}</span
        >
      </div>
    </MarketingRecordCard>
  </MarketingList>
</template>
