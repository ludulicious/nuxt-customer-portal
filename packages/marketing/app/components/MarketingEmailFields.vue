<script setup lang="ts">
import type { EmailCopy } from '../../shared/validation'

defineProps<{ field: string }>()
const copy = defineModel<EmailCopy>({ required: true })
const { t } = useI18n()
const languages = ['en', 'nl'] as const
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2">
    <fieldset v-for="language in languages" :key="language" class="space-y-2">
      <legend class="mb-2 text-sm font-semibold">{{ t(`marketing.language.${language}`) }}</legend>
      <UFormField :name="`${field}.${language}.subject`" :label="t('marketing.subject')">
        <UInput v-model="copy[language].subject" class="w-full" />
      </UFormField>
      <UFormField :name="`${field}.${language}.body`" :label="t('marketing.message')">
        <UTextarea v-model="copy[language].body" class="w-full" :rows="5" />
      </UFormField>
    </fieldset>
  </div>
</template>
