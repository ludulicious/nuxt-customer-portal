<script setup lang="ts">
import type { LetterTemplate } from '../../../../../shared/letter-design'
import { emailKindBadgeColor } from '../../../../../shared/badge-colors'
import {
  starterTemplateDefaults,
  templateVisualStyle,
  type MarketingTemplate
} from '../../../../../shared/email-templates'
import { builtInVisualStyleDefaults } from '../../../../../shared/visual-styles'
import type { EmailKind } from '../../../../../shared/validation'

const api = useMarketing()
const route = useRoute()
const { activeOrganizationId } = usePortalSession()
const { t, locale } = useI18n()
const language = computed<'nl' | 'en'>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const statusFilter = ref<'active' | 'archived'>(route.query.status === 'archived' ? 'archived' : 'active')

const [templatesResult, stylesResult] = await Promise.all([
  useAsyncData(
    () => 'marketing:templates:' + activeOrganizationId.value + ':' + statusFilter.value,
    () => api.templates(undefined, statusFilter.value),
    { watch: [statusFilter] }
  ),
  useAsyncData('marketing:visual-styles:' + activeOrganizationId.value + ':active', () => api.visualStyles('active'))
])

const templates = computed(() => templatesResult.data.value ?? [])
const visualStyles = computed(() => stylesResult.data.value ?? [])
const pending = computed(() => templatesResult.pending.value)
const loadError = computed(() => Boolean(templatesResult.error.value))

const search = ref(typeof route.query.search === 'string' ? route.query.search : '')
const kindFilter = ref<EmailKind | undefined>(
  route.query.kind === 'marketing' || route.query.kind === 'appointment' || route.query.kind === 'topic-invitation'
    ? route.query.kind
    : undefined
)

const filters = computed(() => [
  {
    key: 'kind',
    placeholder: t('marketing.templates.usedFor'),
    items: [
      { value: undefined, label: t('marketing.templates.all') },
      { value: 'marketing', label: t('marketing.templates.usedForMarketing'), color: emailKindBadgeColor('marketing') },
      {
        value: 'appointment',
        label: t('marketing.templates.usedForAppointment'),
        color: emailKindBadgeColor('appointment')
      },
      {
        value: 'topic-invitation',
        label: t('marketing.templates.usedForInvitation'),
        color: emailKindBadgeColor('topic-invitation')
      }
    ]
  },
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
  if (key === 'kind') {
    kindFilter.value =
      value === 'marketing' || value === 'appointment' || value === 'topic-invitation' ? value : undefined
  } else if (key === 'status') {
    statusFilter.value = value === 'archived' ? 'archived' : 'active'
  }
}

function clearFilters() {
  search.value = ''
  kindFilter.value = undefined
  statusFilter.value = 'active'
}

function displayName(item: MarketingTemplate) {
  return item.builtInStarter ? starterTemplateDefaults[item.builtInStarter].name[language.value] : item.name
}

function subjectPreview(item: MarketingTemplate) {
  return item.copy[language.value].subject || item.copy.en.subject || item.copy.nl.subject
}

const hasFilters = computed(() => Boolean(search.value.trim() || kindFilter.value || statusFilter.value === 'archived'))

const filteredTemplates = computed(() => {
  const term = search.value.trim().toLowerCase()
  return templates.value.filter((item) => {
    if (kindFilter.value && item.kind !== kindFilter.value) {
      return false
    }
    if (!term) {
      return true
    }
    return (
      displayName(item).toLowerCase().includes(term) ||
      item.copy.en.subject.toLowerCase().includes(term) ||
      item.copy.nl.subject.toLowerCase().includes(term)
    )
  })
})

function kindLabel(kind: EmailKind) {
  return t(
    kind === 'appointment'
      ? 'marketing.templates.usedForAppointment'
      : kind === 'topic-invitation'
        ? 'marketing.templates.usedForInvitation'
        : 'marketing.templates.usedForMarketing'
  )
}

function styleLabelFor(item: MarketingTemplate) {
  const customId = item.copy.en.design?.visualStyleId ?? item.copy.nl.design?.visualStyleId
  if (customId) {
    const found = visualStyles.value.find((style) => style.id === customId)
    if (found) {
      return found.builtInRole && found.revision === 0
        ? builtInVisualStyleDefaults[found.builtInRole].name[language.value]
        : found.name
    }
  }
  const role = templateVisualStyle(item)
  return builtInVisualStyleDefaults[role].name[language.value]
}

function defaultLabel(role: LetterTemplate) {
  return t(
    role === 'download'
      ? 'marketing.templates.defaultBadgeDownload'
      : role === 'appointment'
        ? 'marketing.templates.defaultBadgeAppointment'
        : 'marketing.templates.defaultBadgeMailing'
  )
}

function subtitleFor(item: MarketingTemplate) {
  const subject = subjectPreview(item)
  if (item.kind === 'topic-invitation') {
    return subject
  }
  const style = styleLabelFor(item)
  return subject ? `${subject} · ${style}` : style
}

function detailLocation(id: string) {
  const query: Record<string, string> = {}
  if (search.value.trim()) {
    query.search = search.value.trim()
  }
  if (kindFilter.value) {
    query.kind = kindFilter.value
  }
  if (statusFilter.value === 'archived') {
    query.status = 'archived'
  }
  const searchParams = new URLSearchParams(query).toString()
  const returnTo = searchParams ? `/admin/marketing/templates?${searchParams}` : undefined
  return {
    path: '/admin/marketing/templates/' + encodeURIComponent(id),
    query: returnTo ? { returnTo } : undefined
  }
}
</script>

<template>
  <ProductsShell
    class="marketing-collection"
    :title="t('marketing.letters.templates')"
    :subtitle="t('marketing.templates.subtitle')"
    icon="i-lucide-panels-top-left"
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
      <UButton icon="i-lucide-plus" color="neutral" variant="outline" size="sm" to="/admin/marketing/templates/new">
        {{ t('marketing.templates.new') }}
      </UButton>
    </template>

    <template #controls>
      <PortalListToolbar
        v-model:search="search"
        :search-placeholder="t('marketing.search')"
        :filters="filters"
        :filter-values="{ kind: kindFilter, status: statusFilter }"
        @filter="setFilter"
      />
      <MarketingAlert v-if="loadError" class="mt-3" color="error" :title="t('marketing.loadFailed')" />
    </template>

    <div class="space-y-3">
      <USkeleton v-if="pending" class="h-16" />
      <template v-else-if="filteredTemplates.length">
        <MarketingRecordCard
          v-for="item in filteredTemplates"
          :key="item.id"
          :to="detailLocation(item.id)"
          :title="displayName(item)"
        >
          <p class="mt-0.5 truncate text-sm text-muted">{{ subtitleFor(item) }}</p>
          <template #status>
            <div class="flex flex-wrap items-center justify-end gap-1.5">
              <UBadge v-if="item.archivedAt" color="warning" variant="outline">{{
                t('marketing.templates.archivedBadge')
              }}</UBadge>
              <UBadge v-if="item.defaultFor" color="primary" variant="subtle">{{
                defaultLabel(item.defaultFor)
              }}</UBadge>
              <UBadge :color="emailKindBadgeColor(item.kind)" variant="subtle">{{ kindLabel(item.kind) }}</UBadge>
              <UBadge v-if="item.html" color="secondary" variant="outline">{{
                t('marketing.templates.customHtml')
              }}</UBadge>
            </div>
          </template>
        </MarketingRecordCard>
      </template>
      <UEmpty
        v-else-if="!loadError"
        :icon="hasFilters ? 'i-lucide-search' : 'i-lucide-panels-top-left'"
        :title="hasFilters ? t('marketing.empty') : t('marketing.templates.empty')"
        :description="hasFilters ? t('marketing.emptyFiltersHelp') : t('marketing.templates.subtitle')"
        variant="outline"
        size="lg"
        class="min-h-60"
      >
        <template #actions>
          <UButton v-if="hasFilters" color="neutral" variant="outline" @click="clearFilters">
            {{ t('marketing.clearFilters') }}
          </UButton>
          <UButton v-else size="lg" icon="i-lucide-plus" to="/admin/marketing/templates/new">
            {{ t('marketing.templates.new') }}
          </UButton>
        </template>
      </UEmpty>
    </div>

    <template #footer>
      <span>{{ t('marketing.records', filteredTemplates.length) }}</span>
    </template>
  </ProductsShell>
</template>
