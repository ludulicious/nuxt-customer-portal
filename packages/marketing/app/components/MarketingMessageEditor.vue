<script setup lang="ts">
import type { Locale } from '../../shared/types'

const props = defineProps<{ language: Locale; rows?: number; appointment?: boolean }>()
const body = defineModel<string>({ required: true })
const { t } = useI18n()
const greeting = computed(() =>
  props.language === 'nl'
    ? '{{#if first_name}}Hoi {{first_name}},{{else}}Hoi,{{/if}}'
    : '{{#if first_name}}Hi {{first_name}},{{else}}Hi,{{/if}}'
)
const displayed = computed({
  get: () => body.value.replaceAll(greeting.value, '{{personal_greeting}}'),
  set: (v: string) => {
    body.value = v.replaceAll('{{personal_greeting}}', greeting.value)
  }
})
const placeholders = computed(() => [
  { label: t('marketing.studio.greeting'), value: '{{personal_greeting}}' },
  ...[
    'first_name',
    ...(props.appointment
      ? ['appointment_title', 'appointment_date', 'appointment_url', 'meeting_url']
      : ['sender_name'])
  ].map((key) => ({ label: t(`marketing.placeholders.${key}`), value: '{{' + key + '}}' }))
])
</script>

<template>
  <PortalMarkdownEditor
    :key="language"
    v-model="displayed"
    simple
    :placeholders="placeholders"
    :picker-label="t('marketing.studio.personalize')"
    :rows="rows"
  />
</template>
