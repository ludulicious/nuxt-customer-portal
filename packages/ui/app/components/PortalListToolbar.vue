<script setup lang="ts">
type Option = {
  label: string
  value: string | undefined
  badgeText?: string
  badgeColor?: string
  color?: string | null
}
const props = withDefaults(
  defineProps<{
    searchPlaceholder?: string
    filters?: Array<{ key: string; placeholder: string; items: Option[] }>
    filterValues?: Record<string, string | undefined>
    sortOptions?: Array<{ label: string; value: string }>
    sortBy?: string
    sortDir?: 'asc' | 'desc'
  }>(),
  { filters: () => [], filterValues: () => ({}), sortOptions: () => [] }
)
const emit = defineEmits<{
  filter: [key: string, value: string | undefined]
  sort: [value: string]
  toggleDirection: []
}>()
const search = defineModel<string>('search', { required: true })
const { t } = useI18n()
const showFilters = ref(false)
const showSort = ref(false)
const toolbar = ref<HTMLElement | null>(null)
const { width } = useElementSize(toolbar)
const isMobile = computed(() => width.value < Math.max(660, 160 + props.filters.length * 208 + 232))

const semanticDotClasses: Record<string, string> = {
  primary: 'bg-primary',
  secondary: 'bg-secondary',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-error'
}
const hexColorPattern = /^#[0-9a-fA-F]{6}$/

function optionColor(item: unknown): string | null {
  if (!item || typeof item !== 'object' || !('color' in item)) {
    return null
  }
  const value = (item as { color?: string | null }).color?.trim()
  if (!value) {
    return null
  }
  return value in semanticDotClasses || hexColorPattern.test(value) ? value : null
}

function dotClass(color: string | null) {
  return color && color in semanticDotClasses ? semanticDotClasses[color] : ''
}

function dotStyle(color: string | null) {
  return color && hexColorPattern.test(color) ? { backgroundColor: color } : undefined
}

function selectedOption(filter: { items: Option[] }, modelValue: unknown) {
  return modelValue == null ? undefined : filter.items.find((item) => item.value === modelValue)
}
</script>

<template>
  <div ref="toolbar" class="shrink-0 border-b border-default pb-4">
    <div class="flex items-center gap-2">
      <UInput
        v-model="search"
        :placeholder="searchPlaceholder || t('common.searchPlaceholder')"
        :aria-label="searchPlaceholder || t('common.searchPlaceholder')"
        icon="i-lucide-search"
        :class="isMobile ? 'min-w-0 flex-1' : 'min-w-40 flex-1 md:max-w-xs'"
      />
      <template v-if="!isMobile">
        <USelect
          v-for="filter in filters"
          :key="filter.key"
          :model-value="filterValues[filter.key]"
          :items="filter.items"
          value-key="value"
          :placeholder="filter.placeholder"
          :aria-label="filter.placeholder"
          class="w-52 shrink-0"
          :ui="{
            content: 'w-max min-w-[var(--reka-select-trigger-width)]',
            itemLabel: 'whitespace-nowrap'
          }"
          @update:model-value="emit('filter', filter.key, $event)"
        >
          <template #default="{ modelValue }">
            <template v-for="selected in [selectedOption(filter, modelValue)]" :key="selected?.value ?? '__empty__'">
              <span v-if="selected" class="inline-flex min-w-0 items-center gap-2">
                <span
                  v-if="optionColor(selected)"
                  class="size-2 shrink-0 rounded-full"
                  :class="dotClass(optionColor(selected))"
                  :style="dotStyle(optionColor(selected))"
                  aria-hidden="true"
                />
                <span class="truncate">{{ selected.label }}</span>
              </span>
              <span v-else class="truncate">{{ filter.placeholder }}</span>
            </template>
          </template>
          <template #item-leading="{ item }">
            <span
              v-if="optionColor(item)"
              class="my-auto size-2 shrink-0 rounded-full"
              :class="dotClass(optionColor(item))"
              :style="dotStyle(optionColor(item))"
              aria-hidden="true"
            />
          </template>
        </USelect>
        <div v-if="sortOptions.length" class="ml-auto flex shrink-0 items-center gap-2">
          <USelect
            :model-value="sortBy"
            :items="sortOptions"
            value-key="value"
            icon="i-lucide-arrow-down-up"
            :aria-label="t('common.sortBy')"
            class="w-44"
            @update:model-value="emit('sort', $event)"
          />
          <UButton
            color="neutral"
            variant="outline"
            :icon="sortDir === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
            :aria-label="t('common.direction')"
            @click="emit('toggleDirection')"
          />
        </div>
      </template>
      <template v-else>
        <UButton
          v-if="filters.length"
          color="neutral"
          variant="outline"
          icon="i-lucide-filter"
          :aria-label="t('common.filters')"
          @click="showFilters = true"
        />
        <UButton
          v-if="sortOptions.length"
          color="neutral"
          variant="outline"
          icon="i-lucide-arrow-down-up"
          :aria-label="t('common.sort')"
          @click="showSort = true"
        />
      </template>
    </div>
    <UModal v-if="showFilters" v-model:open="showFilters" :title="t('common.filters')">
      <template #body>
        <div class="space-y-4">
          <UFormField v-for="filter in filters" :key="filter.key" :label="filter.placeholder">
            <USelect
              :model-value="filterValues[filter.key]"
              :items="filter.items"
              value-key="value"
              class="w-full"
              @update:model-value="emit('filter', filter.key, $event)"
            >
              <template #default="{ modelValue }">
                <template
                  v-for="selected in [selectedOption(filter, modelValue)]"
                  :key="selected?.value ?? '__empty__'"
                >
                  <span v-if="selected" class="inline-flex min-w-0 items-center gap-2">
                    <span
                      v-if="optionColor(selected)"
                      class="size-2 shrink-0 rounded-full"
                      :class="dotClass(optionColor(selected))"
                      :style="dotStyle(optionColor(selected))"
                      aria-hidden="true"
                    />
                    <span class="truncate">{{ selected.label }}</span>
                  </span>
                  <span v-else class="truncate">{{ filter.placeholder }}</span>
                </template>
              </template>
              <template #item-leading="{ item }">
                <span
                  v-if="optionColor(item)"
                  class="my-auto size-2 shrink-0 rounded-full"
                  :class="dotClass(optionColor(item))"
                  :style="dotStyle(optionColor(item))"
                  aria-hidden="true"
                />
              </template>
            </USelect>
          </UFormField>
        </div>
      </template>
    </UModal>
    <UModal v-if="showSort" v-model:open="showSort" :title="t('common.sort')">
      <template #body>
        <div class="space-y-4">
          <USelect
            :model-value="sortBy"
            :items="sortOptions"
            icon="i-lucide-arrow-down-up"
            :aria-label="t('common.sortBy')"
            value-key="value"
            class="w-full"
            @update:model-value="emit('sort', $event)"
          /><UButton
            block
            color="neutral"
            variant="outline"
            :icon="sortDir === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow'"
            @click="emit('toggleDirection')"
          >
            {{ t('common.direction') }}
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
