<script setup lang="ts">
import { builtInVisualStyleDefaults, type VisualStyle } from '../../../../../shared/visual-styles'
import type { VisualStyleTheme } from '../../../../../shared/visual-style-themes'

const api = useMarketing()
const route = useRoute()
const toast = useToast()
const { activeOrganizationId } = usePortalSession()
const { t, locale } = useI18n()
const language = computed<'nl' | 'en'>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const statusFilter = ref<'active' | 'archived'>(route.query.status === 'archived' ? 'archived' : 'active')
const search = ref(typeof route.query.search === 'string' ? route.query.search : '')
const themesOpen = ref(false)
const addingThemeId = ref<string | null>(null)
const themeError = ref('')

const { data, pending, error } = await useAsyncData(
  () => 'marketing:visual-styles:' + activeOrganizationId.value + ':' + statusFilter.value,
  () => api.visualStyles(statusFilter.value),
  { watch: [statusFilter] }
)

const styles = computed(() => data.value ?? [])
const filters = computed(() => [
  {
    key: 'status',
    placeholder: t('marketing.templates.statusFilter'),
    items: [
      { value: 'active', label: t('marketing.templates.statusActive'), color: 'success' },
      { value: 'archived', label: t('marketing.templates.statusArchived'), color: 'warning' }
    ]
  }
])

function setFilter(key: string, value: string | undefined) {
  if (key === 'status') {
    statusFilter.value = value === 'archived' ? 'archived' : 'active'
  }
}

function clearFilters() {
  search.value = ''
  statusFilter.value = 'active'
}

function displayName(style: VisualStyle) {
  return style.builtInRole && style.revision === 0
    ? builtInVisualStyleDefaults[style.builtInRole].name[language.value]
    : style.name
}

function displayDescription(style: VisualStyle) {
  if (style.builtInRole && style.revision === 0) {
    return builtInVisualStyleDefaults[style.builtInRole].description[language.value]
  }
  return style.description || builtInVisualStyleDefaults[style.baseLayout].name[language.value]
}

const hasFilters = computed(() => Boolean(search.value.trim() || statusFilter.value === 'archived'))

const filteredStyles = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) {
    return styles.value
  }
  return styles.value.filter(
    (style) => displayName(style).toLowerCase().includes(term) || displayDescription(style).toLowerCase().includes(term)
  )
})

function detailLocation(id: string) {
  const query: Record<string, string> = {}
  if (search.value.trim()) {
    query.search = search.value.trim()
  }
  if (statusFilter.value === 'archived') {
    query.status = 'archived'
  }
  const params = new URLSearchParams(query).toString()
  const returnTo = params ? `/admin/marketing/visual-styles?${params}` : undefined
  return {
    path: '/admin/marketing/visual-styles/' + encodeURIComponent(id),
    query: returnTo ? { returnTo } : undefined
  }
}

function uniqueStyleName(baseName: string) {
  const existing = new Set(styles.value.map((item) => displayName(item).trim().toLowerCase()))
  if (!existing.has(baseName.trim().toLowerCase())) {
    return baseName
  }
  let suffix = 2
  while (existing.has(`${baseName} ${suffix}`.toLowerCase())) {
    suffix += 1
  }
  return `${baseName} ${suffix}`
}

async function addTheme(theme: VisualStyleTheme) {
  if (addingThemeId.value) {
    return
  }
  addingThemeId.value = theme.id
  themeError.value = ''
  try {
    const lang = language.value
    const created = await api.createVisualStyle({
      name: uniqueStyleName(theme.name[lang]),
      description: theme.description[lang],
      baseLayout: theme.baseLayout,
      html: theme.html,
      accent: null,
      signature: '',
      fields: theme.fields[lang]
    })
    await refreshNuxtData('marketing:visual-styles:' + activeOrganizationId.value + ':active')
    themesOpen.value = false
    toast.add({
      title: t('marketing.visualStyles.themes.added', { name: created.name }),
      color: 'success'
    })
    await navigateTo(detailLocation(created.id))
  } catch {
    themeError.value = t('marketing.saveFailed')
  } finally {
    addingThemeId.value = null
  }
}

function customizeTheme(theme: VisualStyleTheme) {
  themesOpen.value = false
  return navigateTo({
    path: '/admin/marketing/visual-styles/new',
    query: { theme: theme.id }
  })
}
</script>

<template>
  <ProductsShell
    class="marketing-collection"
    :title="t('marketing.visualStyles.title')"
    :subtitle="t('marketing.visualStyles.subtitle')"
    icon="i-lucide-palette"
    constrained
  >
    <template #back>
      <UButton
        variant="link"
        color="neutral"
        size="sm"
        class="self-start"
        icon="i-lucide-arrow-left"
        to="/admin/marketing/management"
        >{{ t('marketing.studio.management') }}</UButton
      >
    </template>

    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <UButton icon="i-lucide-sparkles" color="primary" variant="soft" size="sm" @click="themesOpen = true">
          {{ t('marketing.visualStyles.themes.browse') }}
        </UButton>
        <UButton
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          size="sm"
          to="/admin/marketing/visual-styles/new"
        >
          {{ t('marketing.visualStyles.new') }}
        </UButton>
      </div>
    </template>

    <template #controls>
      <PortalListToolbar
        v-model:search="search"
        :search-placeholder="t('marketing.search')"
        :filters="filters"
        :filter-values="{ status: statusFilter }"
        @filter="setFilter"
      />
      <MarketingAlert
        v-if="error || themeError"
        class="mt-3"
        color="error"
        :title="themeError || t('marketing.loadFailed')"
      />
    </template>

    <div class="space-y-3">
      <USkeleton v-if="pending" class="h-16" />
      <template v-else-if="filteredStyles.length">
        <MarketingRecordCard
          v-for="item in filteredStyles"
          :key="item.id"
          :to="detailLocation(item.id)"
          :title="displayName(item)"
        >
          <p class="mt-0.5 truncate text-sm text-muted">{{ displayDescription(item) }}</p>
          <template #status>
            <div class="flex flex-wrap items-center justify-end gap-1.5">
              <span
                v-if="item.accent"
                class="size-3.5 shrink-0 rounded-full border border-default"
                :style="{ backgroundColor: item.accent }"
                :title="item.accent"
              />
              <UBadge v-if="item.archivedAt" color="warning" variant="outline">{{
                t('marketing.templates.archivedBadge')
              }}</UBadge>
              <UBadge color="primary" variant="subtle">{{
                t('marketing.visualStyles.fieldCount', item.fields.length)
              }}</UBadge>
            </div>
          </template>
        </MarketingRecordCard>
      </template>
      <UEmpty
        v-else-if="!error"
        :icon="hasFilters ? 'i-lucide-search' : 'i-lucide-palette'"
        :title="hasFilters ? t('marketing.empty') : t('marketing.visualStyles.empty')"
        :description="hasFilters ? t('marketing.emptyFiltersHelp') : t('marketing.visualStyles.subtitle')"
        variant="outline"
        size="lg"
        class="min-h-60"
      >
        <template #actions>
          <UButton v-if="hasFilters" color="neutral" variant="outline" @click="clearFilters">
            {{ t('marketing.clearFilters') }}
          </UButton>
          <template v-else>
            <UButton size="lg" icon="i-lucide-sparkles" @click="themesOpen = true">
              {{ t('marketing.visualStyles.themes.browse') }}
            </UButton>
            <UButton
              size="lg"
              color="neutral"
              variant="outline"
              icon="i-lucide-plus"
              to="/admin/marketing/visual-styles/new"
            >
              {{ t('marketing.visualStyles.new') }}
            </UButton>
          </template>
        </template>
      </UEmpty>
    </div>

    <template #footer>
      <span>{{ t('marketing.records', filteredStyles.length) }}</span>
    </template>

    <MarketingVisualStyleThemesModal
      v-if="themesOpen"
      v-model:open="themesOpen"
      mode="create"
      :busy="Boolean(addingThemeId)"
      :busy-theme-id="addingThemeId"
      @add="addTheme"
      @customize="customizeTheme"
    />
  </ProductsShell>
</template>
