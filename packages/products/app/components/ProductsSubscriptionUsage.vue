<script setup lang="ts">
import type { Summary } from '../../shared/subscription-usage'

defineProps<{ metrics: Summary[] }>()
const { locale, t } = useI18n()
</script>

<template>
  <ul v-if="metrics.length" class="my-3 space-y-2 text-sm">
    <li v-for="metric in metrics" :key="metric.source + ':' + metric.name" class="rounded-md bg-elevated p-3">
      <strong>{{ metric.name }}</strong> ·
      <span v-if="metric.unavailable">{{ t('products.sub_unavailable') }}</span>
      <template v-else>
        {{ metric.consumed ?? '—' }} /
        {{ metric.allowance === 'unlimited' ? t('products.sub_unlimited') : (metric.allowance ?? '—') }}
        {{ metric.unit }}
        <span v-if="metric.remaining !== null">
          · {{ t('products.sub_left') }} {{ metric.remaining }} {{ metric.unit }}</span
        >
        <span v-if="metric.outcome"> · {{ t(`products.sub_${metric.outcome}`) }}</span>
        <p class="text-muted">{{ t('products.sub_reset') }} {{ new Date(metric.reset).toLocaleString(locale) }}</p>
      </template>
    </li>
  </ul>
</template>
