<script setup lang="ts">
import { deliveryStatusBadgeColor } from '../../../../shared/badge-colors'

const { t, locale } = useI18n()
const route = useRoute(),
  router = useRouter()
const status = computed(() => (typeof route.query.status === 'string' ? route.query.status : undefined))
const internal = computed(() => route.query.internal === 'true')
const broadcast = computed(() => (typeof route.query.broadcast === 'string' ? route.query.broadcast : undefined))
function setFilter(key: string, value: string | undefined) {
  void router.replace({
    query: { ...route.query, [key]: value === 'all' || value === 'false' ? undefined : value, page: undefined }
  })
}
const filters = computed(() => [
  {
    key: 'status',
    placeholder: t('marketing.studio.allStatuses'),
    items: ['all', 'queued', 'accepted', 'delivered', 'failed', 'skipped'].map((value) => ({
      value,
      label: t(value === 'all' ? 'marketing.studio.allStatuses' : 'marketing.status.' + value),
      color: value === 'all' ? undefined : deliveryStatusBadgeColor(value)
    }))
  },
  {
    key: 'internal',
    placeholder: t('marketing.studio.onlyMail'),
    items: [
      { value: 'false', label: t('marketing.studio.onlyMail') },
      { value: 'true', label: t('marketing.studio.allEvents') }
    ]
  }
])
const { data, search, pending, error, query, setPage } = useMarketingCollection('deliveries', () => ({
  status: status.value,
  broadcast: broadcast.value,
  internal: String(internal.value)
}))
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.deliveries')"
    icon="i-lucide-inbox"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search || !!status || !!broadcast || internal"
    :description="t('marketing.studio.logHelp')"
    :filters="filters"
    :filter-values="{ status: status || 'all', internal: String(internal) }"
    :empty-title="t('marketing.emptyStates.deliveries.title')"
    :empty-description="t('marketing.emptyStates.deliveries.description')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @filter="setFilter"
    @clear-filters="router.replace({ query: {} })"
    @page="setPage"
  >
    <UCard v-for="delivery in data?.items" :key="delivery.id">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="font-semibold">{{ delivery.title || delivery.email }}</h2>
          <p v-if="delivery.title" class="text-sm">{{ delivery.email }}</p>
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
        <UBadge :color="deliveryStatusBadgeColor(delivery.status)" variant="subtle">{{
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
