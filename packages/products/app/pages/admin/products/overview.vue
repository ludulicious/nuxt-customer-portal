<script setup lang="ts">
import type { StoreOverview } from '../../../../shared/store-overview'
import { formatMoney } from '../../../../shared/money'

const { t, locale } = useI18n()
const request = useRequestFetch()
const { data, error, refresh } = await useAsyncData('products:store-overview', () =>
  request<StoreOverview, string>('/api/products/admin/overview')
)
const orders = computed(() => data.value?.orders)
const metrics = computed(() => data.value?.subscriptions)
const revenue = computed(() => Object.entries(metrics.value?.revenue ?? {}).sort(([a], [b]) => a.localeCompare(b)))
const next = computed(() => metrics.value?.nextRenewal)
const statusLinks = [
  { key: 'paid', status: 'active', icon: 'i-lucide-circle-check' },
  { key: 'free', status: 'free', icon: 'i-lucide-gift' },
  { key: 'trials', status: 'trialing', icon: 'i-lucide-hourglass' },
  { key: 'arrears', status: 'past_due', icon: 'i-lucide-circle-alert' }
] as const
const orderStates = [
  { key: 'paid', icon: 'i-lucide-circle-check' },
  { key: 'accepted', icon: 'i-lucide-receipt-text' },
  { key: 'pending', icon: 'i-lucide-clock' },
  { key: 'failed', icon: 'i-lucide-circle-x' },
  { key: 'expired', icon: 'i-lucide-calendar-x' }
] as const
const renewals = { path: '/admin/products/subscriptions', query: { tab: 'renewals' } }
</script>

<template>
  <ProductsShell icon="i-lucide-layout-dashboard" :title="t('products.storeOverview.title')">
    <template #actions>
      <UBadge v-if="data" :color="data.mode === 'sandbox' ? 'warning' : 'success'" variant="subtle">
        {{ t(data.mode === 'sandbox' ? 'products.sandboxMode' : 'products.liveMode') }}
      </UBadge>
    </template>
    <UAlert v-if="error" color="error" :title="t('products.loadFailed')">
      <template #actions
        ><UButton @click="refresh()">{{ t('products.tryAgain') }}</UButton></template
      >
    </UAlert>
    <p v-else-if="!data" role="status">{{ t('products.loading') }}</p>
    <section v-else-if="!orders && !metrics" class="space-y-4 rounded-2xl bg-primary/10 p-8">
      <h2>{{ t('products.storeOverview.empty') }}</h2>
      <UButton to="/admin/products" trailing-icon="i-lucide-arrow-right">{{ t('products.catalog') }}</UButton>
    </section>
    <div v-else class="@container space-y-8 pb-6">
      <div class="grid overflow-hidden rounded-2xl bg-primary/10 @2xl:grid-cols-2">
        <section v-if="orders" class="min-w-0 space-y-4 p-6 @3xl:p-8" :aria-label="t('products.storeOverview.value')">
          <h2 class="caption"><UIcon name="i-lucide-shopping-bag" />{{ t('products.storeOverview.value') }}</h2>
          <div v-for="group in orders.amounts" :key="group.currency" class="space-y-1">
            <div class="amount">
              <strong>{{ formatMoney(group.amount, group.currency, locale) }}</strong>
              <span>{{ group.currency }}</span>
            </div>
            <p class="text-sm text-toned">
              {{
                t('products.storeOverview.average', {
                  amount: formatMoney(group.amount / group.count, group.currency, locale)
                })
              }}
              <span v-if="group.refunded">
                ·
                {{
                  t('products.storeOverview.refunded', { amount: formatMoney(group.refunded, group.currency, locale) })
                }}</span
              >
            </p>
          </div>
          <p v-if="!orders.amounts.length" class="text-toned">{{ t('products.storeOverview.noOrders') }}</p>
          <p class="text-xs leading-relaxed text-muted">{{ t('products.storeOverview.basis') }}</p>
        </section>
        <section
          v-if="metrics"
          class="min-w-0 space-y-4 p-6 @3xl:p-8"
          :class="{ 'bg-primary/10': orders }"
          :aria-label="t('products.subscriptionOverview.revenue')"
        >
          <h2 class="caption"><UIcon name="i-lucide-repeat" />{{ t('products.subscriptionOverview.revenue') }}</h2>
          <div v-for="[currency, annual] in revenue" :key="currency" class="space-y-1">
            <p class="text-sm text-toned">{{ t('products.subscriptionOverview.mrr') }}</p>
            <div class="amount">
              <strong>{{ formatMoney(annual / 12, currency, locale) }}</strong
              ><span>{{ currency }}</span>
            </div>
            <dl class="flex flex-wrap gap-x-2 pt-1 text-sm">
              <dt class="text-toned">{{ t('products.subscriptionOverview.arr') }}</dt>
              <dd class="font-semibold tabular-nums">{{ formatMoney(annual, currency, locale) }}</dd>
            </dl>
          </div>
          <p v-if="!revenue.length" class="text-toned">{{ t('products.subscriptionOverview.noRevenue') }}</p>
        </section>
        <section v-else-if="orders" class="flex flex-col justify-center gap-3 bg-primary/10 p-6 @3xl:p-8">
          <h2 class="caption"><UIcon name="i-lucide-package-check" />{{ t('products.storeOverview.confirmed') }}</h2>
          <div class="amount">
            <strong>{{ (orders.paid + orders.accepted).toLocaleString(locale) }}</strong>
          </div>
          <p class="text-sm">{{ t('products.storeOverview.recent', { n: orders.recent }) }}</p>
        </section>
        <NuxtLink v-if="!orders && metrics" :to="renewals" class="next bg-primary/10 p-6 @3xl:p-8">
          <span class="caption"
            ><UIcon name="i-lucide-calendar-sync" />{{ t('products.subscriptionOverview.next') }}</span
          >
          <template v-if="next">
            <time :datetime="next.date" class="font-serif text-2xl font-semibold text-highlighted">{{
              new Date(next.date).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' })
            }}</time>
            <span class="wrap-anywhere text-sm">{{ next.product }}</span>
          </template>
          <p v-else class="text-toned">{{ t('products.subscriptionOverview.noNext') }}</p>
          <span class="action"
            >{{ t('products.subscriptionOverview.allRenewals') }}<UIcon name="i-lucide-arrow-right"
          /></span>
        </NuxtLink>
      </div>
      <div class="grid items-start gap-8 @2xl:grid-cols-2 @4xl:gap-x-12">
        <section v-if="orders">
          <div class="bar">
            <h2>{{ t('products.orders') }}</h2>
            <NuxtLink :to="{ path: '/admin/products/orders', query: { mode: data.mode } }" class="action"
              >{{ t('products.storeOverview.allOrders') }}<UIcon name="i-lucide-arrow-right"
            /></NuxtLink>
          </div>
          <NuxtLink
            v-for="row in orderStates"
            :key="row.key"
            :to="{ path: '/admin/products/orders', query: { status: row.key, mode: data.mode } }"
            class="line hover:text-primary"
          >
            <span class="symbol"><UIcon :name="row.icon" /></span>
            <span class="flex-1">{{
              row.key === 'accepted' ? t('products.storeOverview.invoice') : t(`products.${row.key}`)
            }}</span>
            <strong>{{ orders[row.key].toLocaleString(locale) }}</strong>
            <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" />
          </NuxtLink>
        </section>
        <section v-if="metrics">
          <div class="bar">
            <h2>{{ t('products.subscriptions') }}</h2>
            <NuxtLink to="/admin/products/subscriptions" class="action"
              >{{ t('products.storeOverview.manage') }}<UIcon name="i-lucide-arrow-right"
            /></NuxtLink>
          </div>
          <NuxtLink
            v-for="row in statusLinks"
            :key="row.key"
            :to="{ path: '/admin/products/subscriptions', query: { status: row.status } }"
            class="line hover:text-primary"
          >
            <span class="symbol" :class="{ 'text-warning': row.key === 'arrears' && metrics.arrears }"
              ><UIcon :name="row.icon"
            /></span>
            <span class="flex-1">{{ t(`products.sub_${row.key}`) }}</span>
            <strong>{{ metrics[row.key].toLocaleString(locale) }}</strong>
            <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" />
          </NuxtLink>
          <NuxtLink v-if="orders" :to="renewals" class="line hover:text-primary">
            <span class="symbol"><UIcon name="i-lucide-calendar-sync" /></span>
            <div class="min-w-0 flex-1">
              <span>{{ t('products.subscriptionOverview.next') }}</span>
              <p v-if="next" class="wrap-anywhere text-xs text-muted">{{ next.product }}</p>
            </div>
            <time v-if="next" :datetime="next.date" class="font-semibold">{{
              new Date(next.date).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })
            }}</time>
            <span v-else>—</span>
            <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" />
          </NuxtLink>
        </section>
        <section>
          <div class="bar">
            <h2>{{ t('products.subscriptionOverview.last') }}</h2>
          </div>
          <dl>
            <div v-if="orders" class="line">
              <dt>{{ t('products.storeOverview.confirmed') }}</dt>
              <dd>{{ orders.recent.toLocaleString(locale) }}</dd>
            </div>
            <template v-if="metrics">
              <div v-for="k in ['converted', 'churn'] as const" :key="k" class="line">
                <dt>{{ t(`products.subscriptionOverview.${k}`) }}</dt>
                <dd>{{ metrics[k].toLocaleString(locale) }}</dd>
              </div>
            </template>
          </dl>
        </section>
        <section v-if="metrics" :class="{ '@2xl:col-start-2': !orders }">
          <div class="bar">
            <h2>{{ t('products.subscriptionOverview.ahead') }}</h2>
            <NuxtLink v-if="orders" :to="renewals" class="action"
              >{{ t('products.renewals.title') }}<UIcon name="i-lucide-arrow-right"
            /></NuxtLink>
          </div>
          <dl class="line">
            <dt>{{ t('products.subscriptionOverview.renewing') }}</dt>
            <dd>{{ metrics.renewals.toLocaleString(locale) }}</dd>
          </dl>
        </section>
      </div>
    </div>
  </ProductsShell>
</template>

<style scoped>
h2,
.amount strong {
  font-family: Georgia, 'Times New Roman', serif;
  color: var(--ui-text-highlighted);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 1.15;
}
h2 {
  font-size: clamp(1.4rem, 2.4vw, 2rem);
}
.caption,
.action,
.bar,
.line,
.amount {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.caption,
.action {
  font: inherit;
  font-weight: 500;
  letter-spacing: normal;
  font-size: 0.875rem;
  gap: 0.5rem;
}
.action {
  color: var(--ui-primary);
}
.action:hover,
.next:hover .action {
  text-decoration: underline;
}
.amount {
  flex-wrap: wrap;
  align-items: baseline;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
}
.amount strong {
  font-size: clamp(1.9rem, 3vw, 2.65rem);
  overflow-wrap: anywhere;
}
.bar,
.line {
  justify-content: space-between;
}
.bar {
  margin-bottom: 1rem;
  flex-wrap: wrap;
}
.line {
  border-top: 1px solid var(--ui-border);
  padding: 0.8rem 0;
  font-size: 0.875rem;
}
.line dd,
.line strong {
  font-size: 1.125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.symbol {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 0.65rem;
  padding: 0.65rem;
  background: color-mix(in srgb, var(--ui-primary) 10%, var(--ui-bg));
  color: var(--ui-primary);
  font-size: 1.15rem;
}
.next {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 0.75rem;
}
</style>
