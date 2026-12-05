<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{ to: RouteLocationRaw; title: string; headingTag?: 'h2' | 'h3' }>()
</script>

<template>
  <NuxtLink
    :to="to"
    class="group block rounded-xl border border-default bg-default px-5 py-4 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
  >
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <component :is="headingTag ?? 'h2'" class="break-words font-semibold">{{ title }}</component>
        <slot />
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <slot name="status" />
        <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" aria-hidden="true" />
      </div>
    </div>
  </NuxtLink>
</template>
