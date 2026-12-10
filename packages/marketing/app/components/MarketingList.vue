<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{
  hasExtraItems?: boolean
  extraCount?: number
  title: string
  description?: string
  icon: string
  total: number
  page: number
  pending: boolean
  filtered: boolean
  emptyTitle: string
  emptyDescription: string
  createLabel?: string
  firstCreateLabel?: string
  createTo?: RouteLocationRaw
  loadError?: string
  filters?: Array<{
    key: string
    placeholder: string
    items: { label: string; value: string; color?: string | null }[]
  }>
  filterValues?: Record<string, string | undefined>
  sortOptions?: { label: string; value: string }[]
  sortBy?: string
  sortDir?: 'asc' | 'desc'
}>()
const search = defineModel<string>('search', { required: true })
const emit = defineEmits<{
  page: [page: number]
  sort: [value: string]
  toggleDirection: []
  filter: [key: string, value: string | undefined]
  clearFilters: []
}>()
const { t } = useI18n()
const route = useRoute()
const management = computed(() =>
  ['segments', 'purposes', 'deliveries', 'emails', 'signup-forms'].includes(route.path.split('/').at(-1) ?? '')
)
</script>

<template>
  <ProductsShell class="marketing-collection" :title="title" :subtitle="description" :icon="icon" constrained>
    <template v-if="management" #back
      ><UButton
        variant="link"
        color="neutral"
        size="sm"
        class="self-start"
        icon="i-lucide-arrow-left"
        to="/admin/marketing/management"
        >{{ t('marketing.studio.management') }}</UButton
      ></template
    >
    <template v-if="createTo && createLabel && (total || filtered)" #actions>
      <UButton icon="i-lucide-plus" color="neutral" variant="outline" size="sm" :to="createTo">
        {{ createLabel }}
      </UButton>
    </template>
    <template #controls>
      <slot name="intro" />
      <PortalListToolbar
        v-model:search="search"
        :search-placeholder="t('marketing.search')"
        :filters="filters"
        :filter-values="filterValues"
        :sort-options="sortOptions"
        :sort-by="sortBy"
        :sort-dir="sortDir"
        @sort="emit('sort', $event)"
        @filter="(key, value) => emit('filter', key, value)"
        @toggle-direction="emit('toggleDirection')"
      />
      <MarketingAlert v-if="loadError" class="mt-3" color="error" :title="loadError" />
    </template>
    <div class="space-y-3">
      <slot />
      <USkeleton v-if="pending" class="h-16" />
      <UEmpty
        v-else-if="!total && !loadError && !hasExtraItems"
        :icon="filtered ? 'i-lucide-search' : icon"
        :title="filtered ? t('marketing.empty') : emptyTitle"
        :description="
          filtered ? t(filters?.length ? 'marketing.emptyFiltersHelp' : 'marketing.emptySearchHelp') : emptyDescription
        "
        variant="outline"
        size="lg"
        class="min-h-72"
      >
        <template v-if="filtered || firstCreateLabel" #actions>
          <UButton v-if="filtered && filters?.length" color="neutral" variant="outline" @click="emit('clearFilters')">
            {{ t('marketing.clearFilters') }}
          </UButton>
          <UButton v-else-if="filtered" color="neutral" variant="outline" @click="search = ''">
            {{ t('marketing.clearSearch') }}
          </UButton>
          <UButton v-else-if="createTo" size="lg" icon="i-lucide-plus" :to="createTo">
            {{ firstCreateLabel }}
          </UButton>
        </template>
      </UEmpty>
    </div>
    <template #footer>
      <span>{{ t('marketing.records', total + (extraCount ?? 0)) }}</span>
      <UPagination
        v-if="total > 20"
        :page="page"
        :total="total"
        :items-per-page="20"
        :disabled="pending"
        @update:page="emit('page', $event)"
      />
    </template>
  </ProductsShell>
</template>

<style scoped>
.marketing-collection :deep(header h1) {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1.8rem, 3vw, 2.7rem);
  line-height: 1.15;
  letter-spacing: -0.03em;
}
</style>
