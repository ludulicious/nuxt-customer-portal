<script setup lang="ts">
const { t } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('signup-forms')
const detailTo = useMarketingRecordLink('signup-forms')
const { data: options, error: optionsError } = await useAsyncData('marketing:options', useMarketing().options)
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
      <p class="text-sm text-muted">{{ options?.purposes.find(({ id }) => id === item.purposeId)?.name }}</p>
      <template #status>
        <UBadge color="neutral" variant="subtle">{{
          t(item.published ? 'marketing.signup.published' : 'marketing.signup.draft')
        }}</UBadge>
      </template>
    </MarketingRecordCard>
  </MarketingList>
</template>
