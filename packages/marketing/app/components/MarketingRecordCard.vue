<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{ to: RouteLocationRaw; title: string }>()
</script>

<template>
  <NuxtLink :to="to" class="block rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
    <UCard class="hover:bg-elevated">
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <h2 class="break-words font-semibold">{{ title }}</h2>
          <slot />
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <slot name="status" />
          <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" aria-hidden="true" />
        </div>
      </div>
    </UCard>
  </NuxtLink>
</template>
