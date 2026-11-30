<script setup lang="ts">
import type { MarketingEmailPreview } from '../../shared/types'

defineProps<{ message: MarketingEmailPreview }>()
const { t } = useI18n()
</script>

<template>
  <div class="min-w-0 space-y-3 rounded-lg border border-default bg-default p-4">
    <p class="break-words text-sm font-semibold">{{ t('marketing.subject') }} · {{ message.subject }}</p>
    <ProductsMarkdown v-if="message.html !== undefined" :html="message.html" />
    <p v-else class="whitespace-pre-wrap break-words text-sm">{{ message.body }}</p>
  </div>
</template>
