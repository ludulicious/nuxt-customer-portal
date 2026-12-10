<script setup lang="ts">
import { isValidHexColor, type MarketingBadgeColor } from '../../shared/badge-colors'

const props = withDefaults(
  defineProps<{
    label: string
    color?: string | null
    fallback?: MarketingBadgeColor
    variant?: 'subtle' | 'outline'
    icon?: string
  }>(),
  {
    color: null,
    fallback: 'primary',
    variant: 'subtle',
    icon: undefined
  }
)

const customColor = computed(() => (isValidHexColor(props.color) ? props.color.trim().toLowerCase() : null))
</script>

<template>
  <span
    v-if="customColor"
    class="mk-color-badge inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium leading-none ring-1 ring-inset"
    :class="variant === 'outline' ? 'mk-color-badge--outline' : 'mk-color-badge--subtle'"
    :style="{ '--mk-badge-color': customColor }"
  >
    <UIcon v-if="icon" :name="icon" class="size-3.5 shrink-0" aria-hidden="true" />
    <span v-else class="size-1.5 shrink-0 rounded-full bg-[var(--mk-badge-color)]" aria-hidden="true" />
    <span class="truncate">{{ label }}</span>
  </span>
  <UBadge v-else :color="fallback" :variant="variant" :icon="icon">
    {{ label }}
  </UBadge>
</template>

<style scoped>
.mk-color-badge {
  color: color-mix(in srgb, var(--mk-badge-color) 62%, var(--ui-text-highlighted));
  --tw-ring-color: color-mix(in srgb, var(--mk-badge-color) 34%, transparent);
}
.mk-color-badge--subtle {
  background-color: color-mix(in srgb, var(--mk-badge-color) 13%, transparent);
}
.mk-color-badge--outline {
  background-color: color-mix(in srgb, var(--mk-badge-color) 6%, transparent);
  --tw-ring-color: color-mix(in srgb, var(--mk-badge-color) 48%, transparent);
}
</style>
