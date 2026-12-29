<script setup lang="ts">
import type { BillingInvoice } from '../../shared/subscription-billing'
import { formatMoney } from '../../shared/money'

defineProps<{ items: BillingInvoice[]; embedded?: boolean }>()
const { t, locale } = useI18n()
</script>

<template>
  <details
    v-if="items.length"
    :open="embedded"
    class="group @container"
    :class="embedded ? 'border-t border-default' : 'portal-surface rounded-xl bg-default ring-1 ring-default'"
  >
    <summary
      class="flex cursor-pointer list-none items-center gap-2.5 px-5 py-4 @xl:px-6 [&::-webkit-details-marker]:hidden"
    >
      <UIcon name="i-lucide-receipt-text" class="size-5 shrink-0 text-primary" />
      <span class="text-sm font-semibold text-highlighted">{{ t('products.subscriptionInvoices') }}</span>
      <UBadge color="neutral" variant="soft" class="rounded-full">{{ items.length }}</UBadge>
      <UIcon name="i-lucide-chevron-down" class="ms-auto size-4 shrink-0 text-muted group-open:rotate-180" />
    </summary>
    <ul class="max-h-80 divide-y divide-default overflow-y-auto border-t border-default">
      <li
        v-for="i in items"
        :key="i.id"
        class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-5 py-3 text-sm @md:grid-cols-[minmax(0,1fr)_auto_auto] @xl:px-6"
      >
        <div>
          <ULink
            v-if="i.url"
            :to="i.url.startsWith('/invoices/') ? { path: i.url, query: { from: 'subscriptions' } } : i.url"
            :target="i.url.startsWith('/') ? undefined : '_blank'"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            {{ i.number }}
            <UIcon v-if="!i.url.startsWith('/')" name="i-lucide-external-link" class="size-3.5 shrink-0" />
          </ULink>
          <span v-else class="font-medium">{{ i.number }}</span>
          <time :datetime="i.date" class="block text-xs text-muted">{{
            new Date(i.date).toLocaleDateString(locale, { dateStyle: 'medium' })
          }}</time>
        </div>
        <UBadge
          :color="i.status === 'paid' ? 'success' : 'neutral'"
          variant="subtle"
          class="row-start-2 w-fit rounded-full text-highlighted @md:row-start-auto"
        >
          {{ i.status === 'paid' ? t('products.paid') : i.status }}
        </UBadge>
        <div class="col-start-2 row-start-1 text-right tabular-nums @md:col-start-3 @md:min-w-28">
          <span class="sr-only">{{ t('products.bill_total') }}</span>
          <strong class="font-semibold text-highlighted">{{ formatMoney(i.total, i.currency, locale) }}</strong>
          <p class="text-xs text-muted">{{ t('products.bill_tax') }} {{ formatMoney(i.tax, i.currency, locale) }}</p>
        </div>
        <div
          v-if="i.paid !== i.total || i.refunded || i.credited"
          class="col-span-full flex flex-wrap gap-x-4 text-xs text-muted"
        >
          <span>{{ t('products.bill_paid') }} {{ formatMoney(i.paid, i.currency, locale) }}</span>
          <span v-if="i.refunded"
            >{{ t('products.bill_refunded') }} {{ formatMoney(i.refunded, i.currency, locale) }}</span
          >
          <span v-if="i.credited"
            >{{ t('products.bill_credited') }} {{ formatMoney(i.credited, i.currency, locale) }}</span
          >
        </div>
      </li>
    </ul>
  </details>
</template>
