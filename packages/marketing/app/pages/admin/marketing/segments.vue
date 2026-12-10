<script setup lang="ts">
const { t } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('segments')
const detailTo = useMarketingRecordLink('segments')
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.segments')"
    icon="i-lucide-tags"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.segments.title')"
    :empty-description="t('marketing.emptyStates.segments.description')"
    :first-create-label="t('marketing.emptyStates.segments.action')"
    :create-label="t('marketing.newSegment')"
    :create-to="detailTo('new')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <template #status>
        <MarketingColorBadge :label="t('marketing.memberCount', item.members)" :color="item.color" fallback="info" />
      </template>
    </MarketingRecordCard>
  </MarketingList>
</template>
