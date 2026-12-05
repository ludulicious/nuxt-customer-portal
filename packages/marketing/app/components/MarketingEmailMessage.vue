<script setup lang="ts">
import type { Locale, MarketingEmailPreview } from '../../shared/types'

defineProps<{ message: MarketingEmailPreview; documentLanguage?: Locale }>()
const { t } = useI18n()
</script>

<template>
  <div class="min-w-0 space-y-3 rounded-lg border border-default bg-default p-4">
    <p class="break-words text-sm font-semibold">{{ t('marketing.subject') }} · {{ message.subject }}</p>
    <iframe
      v-if="documentLanguage && message.html !== undefined"
      :srcdoc="message.html"
      :lang="documentLanguage"
      sandbox=""
      referrerpolicy="no-referrer"
      class="h-[min(52rem,80vh)] w-full rounded-md border border-default bg-white"
      :title="t('marketing.previewEmail')"
    />
    <ProductsMarkdown v-else-if="message.html !== undefined" :html="message.html" />
    <p v-else class="whitespace-pre-wrap break-words text-sm">{{ message.body }}</p>
  </div>
</template>
