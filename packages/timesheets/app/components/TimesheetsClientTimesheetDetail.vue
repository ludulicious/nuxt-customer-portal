<script setup lang="ts">
import { formatTimesheetPeriod } from '@nuxt-customer-portal/timesheets/shared/timesheet-dates'
import type { SubmissionHistoryEventDto } from '@nuxt-customer-portal/timesheets/shared/types/timesheet'

export interface ClientTimesheetDetailEntry {
  id: string
  date: string
  person: string
  project: string
  activity: string
  minutes: number
  note: string | null
}

export interface ClientTimesheetDetailBadge {
  label: string
  color?: 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'
  variant?: 'solid' | 'outline' | 'soft' | 'subtle'
}

const props = withDefaults(
  defineProps<{
    entityName: string
    entityAvatar?: string | null
    periodStartsOn: string
    periodEndsOn: string
    personLabel?: string
    totalMinutes: number
    subtitleSuffix?: string
    statusLabel: string
    statusColor: 'success' | 'error' | 'warning' | 'neutral'
    extraBadges?: readonly Readonly<ClientTimesheetDetailBadge>[]
    message?: string | null
    entries: readonly Readonly<ClientTimesheetDetailEntry>[]
    timeline?: readonly Readonly<SubmissionHistoryEventDto>[]
    flat?: boolean
  }>(),
  {
    entityAvatar: null,
    personLabel: '',
    subtitleSuffix: '',
    extraBadges: () => [],
    message: null,
    timeline: () => [],
    flat: false
  }
)

const { t, locale } = useI18n()
const hours = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
const formatDate = (value: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(`${value}T12:00:00`))
const batchPeriod = (from: string, to: string) => formatTimesheetPeriod(from, to, locale.value)
const distinctPeople = computed(() => new Set(props.entries.map((entry) => entry.person).filter(Boolean)).size)
const entryGroups = computed(() => {
  const groups = new Map<
    string,
    {
      key: string
      date: string
      person: string
      project: string
      activity: string
      minutes: number
      entries: Readonly<ClientTimesheetDetailEntry>[]
    }
  >()
  for (const entry of props.entries) {
    const key = JSON.stringify([entry.date, entry.project, entry.activity, entry.person])
    const group = groups.get(key) ?? {
      key,
      date: entry.date,
      person: entry.person,
      project: entry.project,
      activity: entry.activity,
      minutes: 0,
      entries: []
    }
    group.minutes += entry.minutes
    group.entries.push(entry)
    groups.set(key, group)
  }
  return [...groups.values()]
})
</script>

<template>
  <article :class="flat ? 'overflow-hidden bg-default' : 'overflow-hidden rounded-lg border border-default bg-default'">
    <header class="flex flex-wrap items-start justify-between gap-4 border-b border-default p-5">
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <UAvatar v-if="entityAvatar" :src="entityAvatar" :alt="entityName" size="2xs" />
          <p class="text-sm font-medium text-primary">{{ entityName }}</p>
        </div>
        <h2 class="mt-1 text-xl font-semibold">
          {{ batchPeriod(periodStartsOn, periodEndsOn) }}
        </h2>
        <p class="mt-1 text-sm text-muted">
          <template v-if="personLabel">{{ personLabel }} · </template>
          {{ t('features.timesheets.approvals.totalHours', { hours: hours(totalMinutes) }) }}
          <template v-if="subtitleSuffix"> · {{ subtitleSuffix }}</template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UBadge :color="statusColor" variant="subtle">{{ statusLabel }}</UBadge>
        <UBadge
          v-for="badge in extraBadges"
          :key="badge.label"
          :color="badge.color ?? 'neutral'"
          :variant="badge.variant ?? 'outline'"
        >
          {{ badge.label }}
        </UBadge>
      </div>
    </header>
    <slot name="alert" />
    <p v-if="message" class="border-b border-default bg-elevated/30 px-5 py-3 text-sm whitespace-pre-wrap text-muted">
      {{ message }}
    </p>
    <div v-if="entryGroups.length" class="divide-y divide-default px-5">
      <div v-for="group in entryGroups" :key="group.key" class="grid gap-2 py-4 sm:grid-cols-[7rem_minmax(0,1fr)_5rem]">
        <span class="text-sm text-muted">{{ formatDate(group.date) }}</span>
        <p class="text-sm font-medium">
          <template v-if="distinctPeople > 1">{{ group.person }} · </template>{{ group.project }} · {{ group.activity }}
        </p>
        <strong class="text-sm sm:text-right">{{ hours(group.minutes) }}</strong>
        <ul
          v-if="group.entries.length > 1 || group.entries.some((entry) => entry.note?.trim())"
          class="space-y-2 border-l-2 border-default pl-3 sm:col-start-2 sm:col-span-2"
        >
          <li v-for="entry in group.entries" :key="entry.id" class="flex items-start justify-between gap-4 text-sm">
            <p class="whitespace-pre-line break-words text-muted">{{ entry.note }}</p>
            <span class="shrink-0 tabular-nums">{{ hours(entry.minutes) }}</span>
          </li>
        </ul>
      </div>
    </div>
    <slot name="extra" />
    <TimesheetsSubmissionTimeline v-if="timeline.length" class="p-5" :events="timeline" />
    <footer v-if="$slots.footer" class="flex justify-end gap-2 border-t border-default bg-elevated/40 p-5">
      <slot name="footer" />
    </footer>
  </article>
</template>
