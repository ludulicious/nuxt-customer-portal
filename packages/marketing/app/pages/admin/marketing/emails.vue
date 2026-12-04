<script setup lang="ts">
const { t } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('emails')
const detailTo = useMarketingRecordLink('emails')
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.emails')"
    icon="i-lucide-file-text"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.emails.title')"
    :empty-description="t('marketing.emptyStates.emails.description')"
    :first-create-label="t('marketing.emptyStates.emails.action')"
    :create-label="t('marketing.newEmail')"
    :create-to="detailTo('new')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <p v-if="item.kind !== 'marketing'" class="text-sm text-muted">{{ t(`marketing.emailKinds.${item.kind}`) }}</p>
      <p class="text-sm text-muted">
        {{
          [item.copy.en.subject && t('marketing.language.en'), item.copy.nl.subject && t('marketing.language.nl')]
            .filter(Boolean)
            .join(' · ')
        }}
      </p>
    </MarketingRecordCard>
  </MarketingList>
</template>
