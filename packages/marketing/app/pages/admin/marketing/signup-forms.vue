<script setup lang="ts">
import { publishedBadgeColor } from '../../../../shared/badge-colors'

const { t } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('signup-forms')
const detailTo = useMarketingRecordLink('signup-forms')
const { data: options, error: optionsError } = await useAsyncData('marketing:options', useMarketing().options)
const topicFor = (purposeId: string) => options.value?.purposes.find(({ id }) => id === purposeId)
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.signup.forms')"
    :description="t('marketing.signup.intro')"
    icon="i-lucide-list-checks"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.signup.empty')"
    :empty-description="t('marketing.signup.emptyHelp')"
    :first-create-label="options?.purposes.length ? t('marketing.signup.new') : undefined"
    :create-label="options?.purposes.length ? t('marketing.signup.new') : undefined"
    :create-to="detailTo('new')"
    :load-error="error || optionsError ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <MarketingAlert v-if="options && !options.purposes.length" :title="t('marketing.purposeRequired')" color="warning">
      <template #actions>
        <UButton color="neutral" size="sm" variant="outline" to="/admin/marketing/purposes">{{
          t('marketing.purposes')
        }}</UButton>
      </template>
    </MarketingAlert>
    <MarketingRecordCard v-for="item in data?.items" :key="item.id" :to="detailTo(item.id)" :title="item.name">
      <div v-if="topicFor(item.purposeId)" class="mt-1">
        <MarketingColorBadge
          :label="topicFor(item.purposeId)!.name"
          :color="topicFor(item.purposeId)!.color"
          fallback="primary"
        />
      </div>
      <template #status>
        <UBadge :color="publishedBadgeColor(item.published)" variant="subtle">{{
          t(item.published ? 'marketing.signup.published' : 'marketing.signup.draft')
        }}</UBadge>
      </template>
    </MarketingRecordCard>
  </MarketingList>
</template>
