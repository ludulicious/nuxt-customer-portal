<script setup lang="ts">
import { isValidHexColor, marketingColorPresets, type MarketingBadgeColor } from '../../shared/badge-colors'

withDefaults(
  defineProps<{
    previewLabel: string
    fallback?: MarketingBadgeColor
    disabled?: boolean
  }>(),
  {
    fallback: 'primary',
    disabled: false
  }
)

const model = defineModel<string | null>({ required: true })
const { t } = useI18n()

const selectedHex = computed(() => (isValidHexColor(model.value) ? model.value.toLowerCase() : null))
const pickerValue = computed(() => selectedHex.value ?? marketingColorPresets[0])

function setColor(value: string | null) {
  model.value = value ? value.trim().toLowerCase() : null
}

function onTextInput(value: string | number) {
  const trimmed = String(value).trim()
  if (!trimmed) {
    model.value = null
    return
  }
  model.value = trimmed.startsWith('#') ? trimmed.toLowerCase() : `#${trimmed.toLowerCase()}`
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="preset in marketingColorPresets"
        :key="preset"
        type="button"
        :disabled="disabled"
        :aria-label="t('marketing.badgeColor.choosePreset', { color: preset })"
        :aria-pressed="selectedHex === preset"
        class="relative grid size-7 place-items-center rounded-full border border-black/10 transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 dark:border-white/15"
        :class="selectedHex === preset ? 'ring-2 ring-primary ring-offset-2 ring-offset-default' : ''"
        :style="{ backgroundColor: preset }"
        @click="setColor(preset)"
      >
        <UIcon v-if="selectedHex === preset" name="i-lucide-check" class="size-3.5 text-white drop-shadow-xs" />
      </button>
      <UButton
        v-if="model"
        type="button"
        size="xs"
        color="neutral"
        variant="ghost"
        :disabled="disabled"
        @click="setColor(null)"
      >
        {{ t('marketing.badgeColor.reset') }}
      </UButton>
    </div>

    <div class="flex flex-wrap items-center gap-3">
      <label class="flex items-center gap-2">
        <span class="sr-only">{{ t('marketing.badgeColor.custom') }}</span>
        <input
          type="color"
          :value="pickerValue"
          :disabled="disabled"
          class="size-9 cursor-pointer rounded-md border border-default bg-transparent p-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          @input="setColor(($event.target as HTMLInputElement).value)"
        />
      </label>
      <UInput
        :model-value="model ?? ''"
        :placeholder="t('marketing.badgeColor.placeholder')"
        :aria-label="t('marketing.badgeColor.custom')"
        :disabled="disabled"
        class="w-36 font-mono text-sm"
        @update:model-value="onTextInput"
      />
      <div class="flex items-center gap-2">
        <span class="text-xs text-muted">{{ t('marketing.badgeColor.preview') }}</span>
        <MarketingColorBadge :label="previewLabel" :color="selectedHex" :fallback="fallback" />
      </div>
    </div>
  </div>
</template>
