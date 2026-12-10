<script setup lang="ts">
import type { WorkflowDuration } from '../../shared/workflow-timing'

defineProps<{ field: string }>()
const duration = defineModel<WorkflowDuration>({ required: true })
const { t } = useI18n()
const fields = [
  { key: 'days', max: 365 },
  { key: 'hours', max: 23 },
  { key: 'minutes', max: 59 }
] as const
</script>

<template>
  <UFormField :name="field">
    <div class="grid grid-cols-3 gap-2">
      <UFormField
        v-for="{ key, max } in fields"
        :key="key"
        :name="`${field}.${key}`"
        :label="t(`marketing.duration.${key}`)"
      >
        <UInput v-model.number="duration[key]" type="number" min="0" :max="max" class="w-full" />
      </UFormField>
    </div>
  </UFormField>
</template>
