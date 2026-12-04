<script setup lang="ts">
const { t, locale } = useI18n()
const { data, search, pending, error, query, setPage } = useMarketingCollection('deliveries')
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.deliveries')"
    icon="i-lucide-inbox"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.deliveries.title')"
    :empty-description="t('marketing.emptyStates.deliveries.description')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <UCard v-for="delivery in data?.items" :key="delivery.id">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="font-semibold">{{ delivery.email }}</h2>
          <p class="text-sm text-muted">
            {{ t(`marketing.kind.${delivery.kind}`) }} · {{ new Date(delivery.createdAt).toLocaleString(locale) }}
          </p>
          <p
            v-if="delivery.error"
            class="mt-1 text-sm"
            :class="delivery.status === 'skipped' ? 'text-muted' : 'text-error'"
          >
            {{
              delivery.kind === 'appointment'
                ? t(`marketing.appointmentDeliveryErrors.${delivery.error}`)
                : delivery.error
            }}
          </p>
        </div>
        <UBadge :color="delivery.status === 'failed' ? 'error' : 'neutral'" variant="subtle">{{
          t(
            (delivery.kind === 'segment' || delivery.kind === 'wait') && delivery.status === 'delivered'
              ? 'marketing.contactActivity.state.completed'
              : `marketing.status.${delivery.status}`
          )
        }}</UBadge>
      </div>
    </UCard>
  </MarketingList>
</template>
