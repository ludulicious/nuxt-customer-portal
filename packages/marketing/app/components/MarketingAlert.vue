<script setup lang="ts">
defineProps<{ color: 'error' | 'warning' | 'success'; title: string }>()
const icons = {
  error: 'i-lucide-circle-alert',
  warning: 'i-lucide-triangle-alert',
  success: 'i-lucide-circle-check'
}
</script>

<template>
  <UAlert :color="color" :icon="icons[color]" :title="title" :ui="{ title: 'text-highlighted' }" variant="subtle">
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </UAlert>
</template>
