<script setup lang="ts">
import type { BillingInvoice } from '../../shared/subscription-billing'
import { formatMoney } from '../../shared/money'

const props = defineProps<{ items?: BillingInvoice[] }>()
const { activeOrganizationId, activeOrganizationRole, activeOrganizationType } = usePortalSession()
const { t, locale } = useI18n()
const api = useRequestFetch()
const failed = ref(false)
const history = shallowRef<BillingInvoice[]>([])
watch(
  [activeOrganizationId, activeOrganizationRole, activeOrganizationType],
  async ([id, role], _, onCleanup) => {
    let stale = false
    onCleanup(() => {
      stale = true
    })
    failed.value = false
    history.value = []
    if (props.items || !id || activeOrganizationType.value !== 'CLIENT' || !['owner', 'admin'].includes(role || '')) {
      return
    }
    const result = await api<{ organizationId: string; invoices: BillingInvoice[] }, string>(
      '/api/products/subscriptions/invoices'
    ).catch(() => null)
    if (stale) {
      return
    }
    if (!result || result.organizationId !== id) {
      failed.value = true
    } else {
      history.value = result.invoices
    }
  },
  { immediate: true }
)
</script>

<template>
  <UAlert v-if="failed" color="warning" :title="t('products.sub_invoiceError')" />
  <details v-else-if="(items || history).length" class="max-h-60 overflow-y-auto rounded-lg border border-default p-3">
    <summary class="cursor-pointer font-medium">
      {{ t('products.subscriptionInvoices') }} ({{ (items || history).length }})
    </summary>
    <div v-for="i in items || history" :key="i.id" class="mt-2 flex flex-wrap items-center gap-3 text-sm">
      <ULink :to="i.url || undefined" target="_blank" rel="noopener noreferrer">{{ i.number }}</ULink>
      <span>{{ new Date(i.date).toLocaleDateString(locale) }} · {{ i.status }}</span>
      <span v-for="key in ['total', 'tax', 'paid', 'refunded', 'credited'] as const" :key="key"
        >{{ t(`products.bill_${key}`) }} {{ formatMoney(i[key], i.currency, locale) }}</span
      >
    </div>
  </details>
</template>
