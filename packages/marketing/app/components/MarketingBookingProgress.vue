<script setup lang="ts">
import { deliveryStatusBadgeColor } from '../../shared/badge-colors'
import type { BookingProgress } from '../../shared/workspace'

const props = defineProps<{ workflowId: string }>()
const { t, locale } = useI18n(),
  page = ref(1)
const { data, error } = await useAsyncData(
  'marketing:bookings:' + props.workflowId,
  () =>
    $fetch<BookingProgress[], string>('/api/marketing/admin/workflows-progress', {
      query: { workflowId: props.workflowId, page: page.value }
    }),
  { watch: [page] }
)
</script>

<template>
  <section class="rounded-xl border border-default p-5">
    <h2 class="mb-3 font-serif text-2xl font-semibold">{{ t('marketing.studio.bookingProgress') }}</h2>
    <MarketingAlert v-if="error" color="error" :title="t('marketing.loadFailed')" />
    <p v-else-if="!data?.length" class="text-sm text-muted">{{ t('marketing.studio.noBookings') }}</p>
    <details v-for="r in data?.slice(0, 10)" :key="r.id" class="border-t border-default py-3">
      <summary class="cursor-pointer font-medium">
        {{ r.email }} · {{ new Date(r.startAt).toLocaleString(locale, { timeZone: r.timezone }) }} ({{ r.timezone }})
      </summary>
      <ol class="mt-2 space-y-2 pl-4">
        <li v-for="s in r.steps" :key="s.step" class="flex flex-wrap justify-between gap-2">
          {{ s.step }} · {{ s.name || t('marketing.emailAction')
          }}<UBadge :color="deliveryStatusBadgeColor(s.status)" variant="subtle">{{
            t(`marketing.status.${s.status}`)
          }}</UBadge
          ><small v-if="s.reason" class="w-full text-muted">{{
            t(`marketing.appointmentDeliveryErrors.${s.reason}`)
          }}</small>
        </li>
      </ol>
    </details>
    <div v-if="page > 1 || (data?.length ?? 0) > 10" class="flex gap-2">
      <UButton
        :disabled="page === 1"
        icon="i-lucide-chevron-left"
        :aria-label="t('marketing.studio.previous')"
        @click="page--"
      /><UButton
        :disabled="(data?.length ?? 0) <= 10"
        icon="i-lucide-chevron-right"
        :aria-label="t('marketing.studio.next')"
        @click="page++"
      />
    </div>
  </section>
</template>
