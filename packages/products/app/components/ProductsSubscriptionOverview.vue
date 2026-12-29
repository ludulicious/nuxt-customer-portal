<script setup lang="ts">
import type { AdminOverview } from '../../shared/subscription-admin'
import { formatMoney } from '../../shared/money'

const props = defineProps<Pick<AdminOverview, 'metrics' | 'mode'>>()
const { t, locale } = useI18n()
const revenue = computed(() => Object.entries(props.metrics.revenue).sort(([a], [b]) => a.localeCompare(b)))
const next = computed(() => props.metrics.nextRenewal)
const statusLinks = [
  { key: 'paid', status: 'active', icon: 'i-lucide-circle-check' },
  { key: 'free', status: 'free', icon: 'i-lucide-gift' },
  { key: 'trials', status: 'trialing', icon: 'i-lucide-hourglass' },
  { key: 'arrears', status: 'past_due', icon: 'i-lucide-circle-alert' }
] as const
const renewals = { path: '/admin/products/subscriptions', query: { tab: 'renewals' } }
</script>

<template>
  <div class="@container space-y-7 pb-5">
    <section
      class="grid overflow-hidden rounded-2xl bg-primary/10 @2xl:grid-cols-[1.4fr_1fr]"
      :aria-label="t('products.subscriptionOverview.revenue')"
    >
      <div class="min-w-0 space-y-5 p-6 @3xl:p-8">
        <div class="flex flex-wrap items-center gap-2 text-sm font-medium">
          <UIcon name="i-lucide-chart-no-axes-combined" class="size-5 text-primary" />
          {{ t('products.subscriptionOverview.revenue') }}
          <UBadge color="neutral" variant="subtle" size="sm">{{
            t(mode === 'sandbox' ? 'products.sandboxMode' : 'products.liveMode')
          }}</UBadge>
        </div>
        <div v-if="revenue.length" class="space-y-4">
          <div
            v-for="[currency, annual] in revenue"
            :key="currency"
            class="space-y-1 not-first:border-t not-first:border-default not-first:pt-4"
          >
            <p class="text-sm text-toned">{{ t('products.subscriptionOverview.mrr') }}</p>
            <div class="flex flex-wrap items-baseline gap-2">
              <strong
                class="font-serif text-4xl font-semibold tracking-tight text-highlighted tabular-nums wrap-anywhere @3xl:text-5xl"
                >{{ formatMoney(annual / 12, currency, locale) }}</strong
              >
              <span class="text-sm font-medium text-muted">{{ currency }}</span>
            </div>
            <dl class="flex flex-wrap gap-x-2 pt-1 text-sm">
              <dt class="text-toned">{{ t('products.subscriptionOverview.arr') }}</dt>
              <dd class="font-semibold tabular-nums">{{ formatMoney(annual, currency, locale) }}</dd>
            </dl>
          </div>
        </div>
        <p v-else class="text-toned">{{ t('products.subscriptionOverview.noRevenue') }}</p>
      </div>
      <NuxtLink
        :to="renewals"
        class="group flex min-w-0 flex-col items-start justify-center gap-3 bg-primary/10 p-6 transition-colors hover:bg-primary/15 @3xl:p-8"
      >
        <span class="flex items-center gap-2 text-sm font-medium">
          <UIcon name="i-lucide-calendar-sync" class="size-5 text-primary" />
          {{ t('products.subscriptionOverview.next') }}
        </span>
        <div v-if="next" class="space-y-1">
          <time
            :datetime="next.date"
            class="block font-serif text-2xl font-semibold tracking-tight text-highlighted @3xl:text-3xl"
            >{{ new Date(next.date).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' }) }}</time
          >
          <p class="wrap-anywhere text-sm text-toned">{{ next.product }}</p>
        </div>
        <p v-else class="text-sm text-toned">{{ t('products.subscriptionOverview.noNext') }}</p>
        <span class="inline-flex items-center gap-2 text-sm font-medium text-primary group-hover:underline">
          {{ t('products.subscriptionOverview.allRenewals') }}<UIcon name="i-lucide-arrow-right" class="size-4" />
        </span>
      </NuxtLink>
    </section>
    <div class="grid items-start gap-7 @2xl:grid-cols-2 @4xl:gap-10">
      <section>
        <h2 class="mb-4 font-serif text-2xl font-semibold tracking-tight text-highlighted">
          {{ t('products.subscriptionOverview.now') }}
        </h2>
        <NuxtLink
          v-for="row in statusLinks"
          :key="row.key"
          :to="{ path: '/admin/products/subscriptions', query: { status: row.status } }"
          class="flex items-center gap-3 border-t border-default py-3.5 text-sm hover:text-primary"
        >
          <span
            class="grid size-9 shrink-0 place-items-center rounded-lg"
            :class="
              row.key === 'arrears' && metrics.arrears ? 'bg-warning/10 text-warning' : 'bg-primary/10 text-primary'
            "
          >
            <UIcon :name="row.icon" class="size-5" />
          </span>
          <span class="flex-1">{{ t(`products.sub_${row.key}`) }}</span>
          <strong class="text-lg tabular-nums">{{ metrics[row.key].toLocaleString(locale) }}</strong>
          <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" />
        </NuxtLink>
      </section>
      <section>
        <h2 class="mb-4 font-serif text-2xl font-semibold tracking-tight text-highlighted">
          {{ t('products.subscriptionOverview.last') }}
        </h2>
        <dl>
          <div
            v-for="k in ['converted', 'churn'] as const"
            :key="k"
            class="flex items-center justify-between gap-3 border-t border-default py-4"
          >
            <dt class="text-sm">{{ t(`products.subscriptionOverview.${k}`) }}</dt>
            <dd class="text-lg font-semibold tabular-nums">{{ metrics[k].toLocaleString(locale) }}</dd>
          </div>
        </dl>
        <h2 class="mt-5 mb-4 font-serif text-2xl font-semibold tracking-tight text-highlighted">
          {{ t('products.subscriptionOverview.ahead') }}
        </h2>
        <dl class="flex items-center justify-between gap-3 border-t border-default py-4">
          <dt class="text-sm">{{ t('products.subscriptionOverview.renewing') }}</dt>
          <dd class="text-lg font-semibold tabular-nums">{{ metrics.renewals.toLocaleString(locale) }}</dd>
        </dl>
      </section>
    </div>
  </div>
</template>
