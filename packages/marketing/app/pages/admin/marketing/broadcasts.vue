<script setup lang="ts">
const { t, locale } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('broadcasts')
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
    :create-to="detailTo('new')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <p class="text-sm text-muted">
        {{ item.segment }} · <template v-if="item.purpose">{{ item.purpose }} · </template>
        {{ t('marketing.recipientCount', item.recipients) }} · {{ new Date(item.createdAt).toLocaleDateString(locale) }}
      </p>
    </MarketingRecordCard>
  </MarketingList>
</template>
