<script setup lang="ts">
import type { Component } from 'vue'
import type { ActivityTypeDto, ProjectDto } from '@nuxt-customer-portal/timesheets/shared/types/timesheet'
import TimesheetsAdminActivities from './TimesheetsAdminActivities.vue'
import TimesheetsAdminApprovals from './TimesheetsAdminApprovals.vue'
import TimesheetsAdminProjects from './TimesheetsAdminProjects.vue'
import TimesheetsAdminRates from './TimesheetsAdminRates.vue'
import TimesheetsAdminReports from './TimesheetsAdminReports.vue'
import TimesheetsAdminSettings from './TimesheetsAdminSettings.vue'

type AdminSection = 'approvals' | 'projects' | 'activities' | 'rates' | 'settings' | 'reports'
type CrudSectionView = {
  canCreate: boolean
  openCreate: () => void
  refreshList: () => Promise<unknown>
  showCreate: boolean
}

const props = defineProps<{ section: AdminSection }>()
const sectionComponents = {
  approvals: TimesheetsAdminApprovals,
  projects: TimesheetsAdminProjects,
  activities: TimesheetsAdminActivities,
  rates: TimesheetsAdminRates,
  settings: TimesheetsAdminSettings,
  reports: TimesheetsAdminReports
} satisfies Record<AdminSection, Component>
const sectionTitleKeys = {
  approvals: 'approvals',
  projects: 'projects',
  activities: 'activities',
  rates: 'teamRates',
  settings: 'workspaceSettings',
  reports: 'reports'
} satisfies Record<AdminSection, string>
const sectionIcons: Partial<Record<AdminSection, string>> = {
  projects: 'i-lucide-folder-kanban',
  activities: 'i-lucide-tags'
}
const createLabelKeys: Partial<Record<AdminSection, string>> = {
  projects: 'newProject',
  activities: 'newActivity'
}
const { t } = useI18n()
const timesheets = useTimesheets()
const sectionViewRef = ref<CrudSectionView | null>(null)
const refreshing = ref(false)
const sectionComponent = computed(() => sectionComponents[props.section])
const titleKey = computed(() => sectionTitleKeys[props.section])
const sectionTitle = computed(() => t(`features.timesheets.admin.${titleKey.value}`))
const sectionSubtitle = computed(() => t(`features.timesheets.admin.sectionSubtitles.${props.section}`))
const hasConstrainedList = computed(() => ['projects', 'activities'].includes(props.section))
const createLabel = computed(() =>
  createLabelKeys[props.section] ? t(`features.timesheets.admin.${createLabelKeys[props.section]}`) : ''
)
const projectListing =
  props.section === 'projects'
    ? useTimesheetsAdminList<ProjectDto>({
        endpoint: '/api/timesheets/admin/projects',
        filterKeys: ['clientOrganizationId', 'status'],
        defaultFilters: { status: 'ACTIVE' },
        defaultSort: 'name'
      })
    : undefined
const activityListing =
  props.section === 'activities'
    ? useTimesheetsAdminList<ActivityTypeDto>({
        endpoint: '/api/timesheets/admin/activities',
        filterKeys: ['active', 'billable'],
        defaultSort: 'name'
      })
    : undefined
const [{ data, pending, error, refresh }] = await Promise.all([
  useAsyncData(`timesheets-admin-${props.section}`, () => timesheets.adminBootstrap(props.section)),
  (projectListing ?? activityListing)?.load()
])
const openCreate = () => sectionViewRef.value?.openCreate()
const refreshSection = async () => {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    await Promise.all([refresh(), sectionViewRef.value?.refreshList()])
  } finally {
    refreshing.value = false
  }
}

useSeoMeta({ title: sectionTitle })
</script>

<template>
  <TimesheetsPageShell
    class="timesheet-admin h-full min-h-0"
    :setup-status="data?.setupStatus"
    :setup-status-pending="!data && !error"
    :class="hasConstrainedList ? 'flex flex-col overflow-hidden' : 'space-y-6 overflow-y-auto'"
  >
    <header :class="hasConstrainedList ? 'mb-6 shrink-0' : ''">
      <div class="flex items-end justify-between gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <UIcon v-if="sectionIcons[section]" :name="sectionIcons[section]" class="size-6 shrink-0" />
            <h1 class="text-2xl font-semibold text-highlighted">{{ sectionTitle }}</h1>
          </div>
          <p class="mt-1 hidden text-sm text-muted sm:block">{{ sectionSubtitle }}</p>
        </div>
        <div v-if="hasConstrainedList" class="flex shrink-0 items-center gap-1">
          <UButton
            v-if="sectionViewRef?.showCreate"
            class="rounded-full sm:hidden"
            icon="i-lucide-plus"
            :aria-label="createLabel"
            :disabled="!sectionViewRef.canCreate"
            @click="openCreate"
          />
          <UButton
            v-if="sectionViewRef?.showCreate"
            icon="i-lucide-plus"
            size="sm"
            variant="outline"
            class="hidden h-8 sm:inline-flex"
            :disabled="!sectionViewRef.canCreate"
            @click="openCreate"
          >
            {{ createLabel }}
          </UButton>
          <UButton
            icon="i-lucide-refresh-cw"
            color="neutral"
            variant="ghost"
            size="sm"
            :loading="refreshing"
            :aria-label="t('features.timesheets.admin.refresh')"
            @click="refreshSection"
          />
        </div>
      </div>
    </header>
    <div v-if="pending && !data" class="flex justify-center py-12 text-muted" role="status">
      <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
      <span class="sr-only">{{ t('features.timesheets.loading') }}</span>
    </div>
    <UAlert v-if="error" color="error" :title="t('features.timesheets.messages.fetchError')" />
    <slot v-if="data" :data="data" :refresh="refresh">
      <component
        :is="sectionComponent"
        ref="sectionViewRef"
        :key="props.section"
        :data="data"
        :listing="projectListing ?? activityListing"
        :refresh="refresh"
        :class="hasConstrainedList ? 'min-h-0 flex-1' : ''"
      />
    </slot>
  </TimesheetsPageShell>
</template>
