<script setup lang="ts">
import { z } from 'zod'
import {
  reviewPeriodIncludesMonth,
  shiftReviewMonth,
  showReviewPeriod,
  reviewClientOptions
} from '../../shared/client-review-month'
import type {
  ClientReviewPeriodDto,
  ClientReviewRequestDto,
  ClientReviewRequestSummaryDto
} from '../../shared/types/client-review-request'
import type { SubmissionHistoryEventDto } from '../../shared/types/timesheet'
import type { ClientTimesheetDetailBadge } from './TimesheetsClientTimesheetDetail.vue'

const props = defineProps<{ clientSide?: boolean }>()
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
// Keep request controls separate from the historical list's query parameters.
const queryControl = (key: string, fallback: string, valid: (value: string) => boolean = () => true) =>
  computed({
    get: () => {
      const value = route.query[key]
      return typeof value === 'string' && valid(value) ? value : fallback
    },
    set: (value: string) => {
      void router.replace({
        query: {
          ...route.query,
          requestPage: undefined,
          ...(key === 'reviewMonth' ? { request: undefined } : {}),
          [key]: value === fallback ? undefined : value
        }
      })
    }
  })
const toast = useToast()
const prefix = 'features.timesheets.reviewPeriods.'
const statusColors = {
  PENDING: 'warning',
  APPROVED: 'success',
  AUTO_APPROVED: 'success',
  DISPUTED: 'error',
  WITHDRAWN: 'neutral'
} as const
const endpoint = computed(() => `/api/timesheets/${props.clientSide ? 'client' : 'admin'}/review-requests`)
const month = queryControl(
  'reviewMonth',
  shiftReviewMonth(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }).slice(0, 7), -1),
  (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
)
const linkedId = typeof route.query.request === 'string' ? route.query.request : null
const linkedResult = linkedId
  ? await useFetch<ClientReviewRequestDto, import('#app').NuxtError<unknown>, string>(
      `${endpoint.value}/${encodeURIComponent(linkedId)}`,
      { watch: false }
    )
  : null
const linkedRequest = linkedResult?.data.value
const preparedMonth =
  !props.clientSide && linkedRequest && !reviewPeriodIncludesMonth(linkedRequest, month.value)
    ? linkedRequest.startsOn.slice(0, 7)
    : month.value
if (!props.clientSide && preparedMonth !== month.value) {
  await router.replace({ query: { ...route.query, reviewMonth: preparedMonth } })
}
const changingMonth = computed(() => !props.clientSide && month.value !== preparedMonth)
const monthLabel = computed(() =>
  new Intl.DateTimeFormat(locale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${preparedMonth}-01T00:00:00Z`)
  )
)
const search = queryControl('requestSearch', '')
const status = queryControl('requestStatus', 'ALL', (value) =>
  ['ALL', 'PENDING', 'APPROVED', 'DISPUTED', 'WITHDRAWN', 'AUTO_APPROVED'].includes(value)
)
const pageQuery = queryControl('requestPage', '1', (value) => /^[1-9]\d*$/.test(value))
const page = computed({
  get: () => Math.min(Number(pageQuery.value), Math.max(1, Math.ceil(filtered.value.length / 10))),
  set: (value: number) => {
    pageQuery.value = String(value)
  }
})
const requestFetch = useFetch<ClientReviewRequestSummaryDto[], import('#app').NuxtError<unknown>, string>(
  endpoint.value,
  {
    query: { summary: 'true', ...(!props.clientSide ? { month: preparedMonth } : {}) },
    watch: false
  }
)
const periodFetch = useFetch<
  { periods: ClientReviewPeriodDto[]; startsOn: string },
  import('#app').NuxtError<unknown>,
  string
>('/api/timesheets/admin/review-periods', {
  key: `client-review-periods:${preparedMonth}`,
  query: { month: preparedMonth },
  immediate: !props.clientSide,
  watch: false
})
const [
  { data: requests, error, refresh },
  { data: periodData, pending: periodsPending, error: periodsError, refresh: refreshPeriods }
] = await Promise.all([requestFetch, periodFetch])
const requestsForMonth = computed(() => requests.value ?? [])
const periods = computed(() => periodData.value?.periods ?? [])
const clientQuery = queryControl('reviewClient', 'ALL')
const clientOptions = computed(() => [
  { label: t(prefix + 'allClients'), value: 'ALL' },
  ...reviewClientOptions(periods.value, requestsForMonth.value)
])
const clientFilter = computed({
  get: () => (clientOptions.value.some((client) => client.value === clientQuery.value) ? clientQuery.value : 'ALL'),
  set: (value: string) => {
    clientQuery.value = value
  }
})
const clientPeriods = computed(() =>
  periods.value.filter((period) => clientFilter.value === 'ALL' || period.workspaceClientId === clientFilter.value)
)
const emptyQuery = queryControl('emptyPeriods', '')
const showEmpty = computed({
  get: () => emptyQuery.value === 'true',
  set: (value: boolean) => {
    emptyQuery.value = value ? 'true' : ''
  }
})
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat(locale.value, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(new Date(`${value}T00:00:00Z`))
const visiblePeriods = computed(() =>
  clientPeriods.value
    .filter((period) => showReviewPeriod(period, showEmpty.value))
    .toSorted(
      (a, b) =>
        Number(b.canSend) - Number(a.canSend) ||
        a.clientName.localeCompare(b.clientName) ||
        a.startsOn.localeCompare(b.startsOn)
    )
)
const readyCount = computed(() => clientPeriods.value.filter((period) => period.canSend).length)
const periodStatus = (period: ClientReviewPeriodDto) =>
  period.canSend ? 'ready' : !period.availableCount && !period.outstandingCount ? 'emptyPeriod' : 'needsAttention'
const sortBy = queryControl('requestSort', 'startsOn', (value) => ['startsOn', 'clientName'].includes(value))
const directionQuery = queryControl('requestDirection', 'desc', (value) => ['asc', 'desc'].includes(value))
const sortDir = computed<'asc' | 'desc'>({
  get: () => (directionQuery.value === 'asc' ? 'asc' : 'desc'),
  set: (value) => {
    directionQuery.value = value
  }
})
const requestFilters = computed(() => [
  {
    key: 'status',
    placeholder: t(prefix + 'status'),
    items: [
      { label: t('features.timesheets.approvals.allStatuses'), value: undefined },
      ...['PENDING', 'APPROVED', 'DISPUTED', 'WITHDRAWN', ...(!props.clientSide ? ['AUTO_APPROVED'] : [])].map(
        (value) => ({
          value,
          label: t(prefix + 'statuses.' + value)
        })
      )
    ]
  }
])
const sortOptions = computed(() => [
  { value: 'startsOn', label: t(prefix + 'period') },
  { value: 'clientName', label: t(prefix + 'client') }
])
const busy = ref(false)
const affectedRequests = ref<Array<{ id: string; clientName: string; startsOn: string; endsOn: string }>>([])
const filtered = computed(() =>
  requestsForMonth.value
    .filter(
      (r) =>
        (props.clientSide || clientFilter.value === 'ALL' || r.workspaceClientId === clientFilter.value) &&
        (status.value === 'ALL' || r.status === status.value) &&
        `${r.clientName} ${r.supplierName} ${r.startsOn} ${r.endsOn}`.toLowerCase().includes(search.value.toLowerCase())
    )
    .toSorted((a, b) => {
      const left = sortBy.value === 'clientName' ? (props.clientSide ? a.supplierName : a.clientName) : a.startsOn
      const right = sortBy.value === 'clientName' ? (props.clientSide ? b.supplierName : b.clientName) : b.startsOn
      return (left.localeCompare(right) || a.id.localeCompare(b.id)) * (sortDir.value === 'asc' ? 1 : -1)
    })
)
const visible = computed(() => filtered.value.slice((page.value - 1) * 10, page.value * 10))
const selected = ref<ClientReviewRequestDto | null>(null)
const actionRequest = ref<Pick<ClientReviewRequestDto, 'id' | 'version'> | null>(null)
const detailPending = ref(false)
const detailError = ref(false)
let detailGeneration = 0
const selectedPeriod = ref<ClientReviewPeriodDto | null>(null)
const action = ref<'SEND' | 'APPROVE' | 'DISPUTE' | 'WITHDRAW'>('SEND')
const open = ref(false)
const detailsOpen = ref(false)
const state = reactive({ comment: '' })
const schema = computed(() =>
  z.object({ comment: action.value === 'DISPUTE' ? z.string().trim().min(1).max(5000) : z.string().trim().max(5000) })
)
const begin = (
  nextAction: typeof action.value,
  request: Pick<ClientReviewRequestDto, 'id' | 'version'> | null = null,
  period: ClientReviewPeriodDto | null = null
) => {
  action.value = nextAction
  actionRequest.value = request
  selectedPeriod.value = period
  state.comment = ''
  detailsOpen.value = false
  open.value = true
}
const submit = async () => {
  busy.value = true
  try {
    if (action.value === 'SEND' && selectedPeriod.value) {
      await $fetch<unknown, string>('/api/timesheets/admin/review-requests', {
        method: 'POST',
        body: { ...selectedPeriod.value, message: state.comment }
      })
    } else if (actionRequest.value) {
      const url =
        action.value === 'WITHDRAW'
          ? `/api/timesheets/admin/review-requests/${actionRequest.value.id}/withdraw`
          : `/api/timesheets/client/review-requests/${actionRequest.value.id}`
      await $fetch<unknown, string>(url, {
        method: 'POST',
        body: { version: actionRequest.value.version, action: action.value, comment: state.comment }
      })
    }
    open.value = false
    await Promise.all([refresh(), refreshPeriods()])
    toast.add({ title: t(prefix + 'saved'), color: 'success' })
  } catch (cause) {
    const failure = cause as { data?: { message?: string } }
    toast.add({ title: t(prefix + 'error'), description: failure.data?.message, color: 'error' })
    await Promise.all([refresh(), refreshPeriods()])
  } finally {
    busy.value = false
  }
}
const reopen = async (submissionId: string) => {
  busy.value = true
  try {
    await $fetch<unknown, string>(`/api/timesheets/admin/review-submissions/${submissionId}/reopen`, { method: 'POST' })
    affectedRequests.value = []
    await Promise.all([refresh(), refreshPeriods()])
    toast.add({ title: t(prefix + 'reopened'), color: 'success' })
  } catch (cause) {
    const failure = cause as { data?: { message?: string; data?: { requests?: typeof affectedRequests.value } } }
    affectedRequests.value = failure.data?.data?.requests ?? []
    toast.add({ title: t(prefix + 'error'), description: failure.data?.message, color: 'error' })
  } finally {
    busy.value = false
  }
}
const detailById = async (requestId: string) => {
  const generation = ++detailGeneration
  detailsOpen.value = true
  detailPending.value = true
  detailError.value = false
  try {
    const result = await $fetch<ClientReviewRequestDto, string>(`${endpoint.value}/${encodeURIComponent(requestId)}`)
    if (generation === detailGeneration) {
      selected.value = result
    }
  } catch {
    if (generation === detailGeneration) {
      detailError.value = true
    }
  } finally {
    if (generation === detailGeneration) {
      detailPending.value = false
    }
  }
}
const detail = (request: ClientReviewRequestSummaryDto) => detailById(request.id)
const openReplacement = async (requestId: string) => {
  await router.replace({ query: { ...route.query, request: requestId } })
  await detailById(requestId)
}
const selectedPeople = computed(() =>
  [...new Set((selected.value?.entries ?? []).map((entry) => entry.person).filter(Boolean))].join(', ')
)
const selectedTotalMinutes = computed(() =>
  (selected.value?.entries ?? []).reduce((sum, entry) => sum + entry.minutes, 0)
)
const selectedExtraBadges = computed<ClientTimesheetDetailBadge[]>(() => [
  ...(selected.value?.supplementary ? [{ label: t(prefix + 'supplementary'), variant: 'outline' as const }] : []),
  ...(selected.value?.replacesId ? [{ label: t(prefix + 'replacement'), variant: 'outline' as const }] : [])
])
const selectedTimeline = computed<SubmissionHistoryEventDto[]>(() =>
  (selected.value?.history ?? []).map((event, index) => ({
    id: `${selected.value?.id ?? 'request'}-${index}`,
    action: event.action === 'SENT' ? 'CLIENT_SUBMITTED' : event.action,
    actorUserId: event.actorId,
    actorName: event.actor,
    actorImage: null,
    clientName: null,
    comment: event.comment,
    createdAt: event.createdAt
  }))
)
if (linkedRequest) {
  selected.value = linkedRequest
  detailsOpen.value = true
}
</script>

<template>
  <section class="space-y-4" :inert="changingMonth" :aria-busy="changingMonth || periodsPending">
    <h2 v-if="clientSide" class="text-xl font-semibold">{{ t(prefix + (clientSide ? 'clientTitle' : 'title')) }}</h2>
    <UAlert v-if="error || linkedResult?.error.value" color="error" :title="t(prefix + 'error')" />
    <UAlert v-if="affectedRequests.length" color="warning" :title="t(prefix + 'withdrawHelp')"
      ><template #description
        ><ul>
          <li v-for="request in affectedRequests" :key="request.id">
            <NuxtLink :to="`/timesheets/client-approvals?request=${request.id}`" class="underline"
              >{{ request.clientName }} · {{ request.startsOn }} – {{ request.endsOn }}</NuxtLink
            >
          </li>
        </ul></template
      ></UAlert
    >
    <div
      v-if="!clientSide"
      class="flex flex-col gap-3 border-b border-default pb-4 xl:flex-row xl:items-end xl:justify-between"
    >
      <div class="min-w-0">
        <h2 class="text-xl font-semibold">{{ monthLabel }}</h2>
      </div>
      <div class="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-end xl:w-auto">
        <UFormField :label="t(prefix + 'clientFilter')" class="w-full min-w-0 sm:w-64">
          <USelectMenu
            v-model="clientFilter"
            :items="clientOptions"
            value-key="value"
            class="w-full"
            :loading="periodsPending"
          />
        </UFormField>
        <UFormField :label="t(prefix + 'month')" class="w-full min-w-0 sm:w-80">
          <TimesheetsMonthPicker :model-value="preparedMonth" @update:model-value="month = $event" />
        </UFormField>
      </div>
    </div>
    <section v-if="!clientSide" class="space-y-3" :aria-label="t(prefix + 'prepareTitle')">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0">
          <h3 class="flex items-center gap-2 text-lg font-semibold">
            <UIcon name="i-lucide-send" class="size-5 shrink-0 text-primary" aria-hidden="true" />
            {{ t(prefix + 'prepareTitle') }}
          </h3>
        </div>
        <UCheckbox v-model="showEmpty" :label="t(prefix + 'showEmpty')" />
      </div>
      <div class="flex min-h-5 items-center gap-2 text-sm" role="status" aria-live="polite">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin"
          :class="{ invisible: !changingMonth && !periodsPending }"
          :aria-label="t(prefix + 'loading')"
        />
        <span v-if="!periodsError && readyCount" class="text-success">{{
          t(prefix + 'readyCount', { count: readyCount })
        }}</span>
      </div>
      <div v-if="periodsPending && !periodData" class="space-y-3" role="status" :aria-label="t(prefix + 'loading')">
        <USkeleton v-for="index in 2" :key="index" class="h-24 w-full" />
      </div>
      <UAlert v-else-if="periodsError && !periodData" color="error" :title="t(prefix + 'periodsError')">
        <template #actions
          ><UButton variant="outline" color="neutral" @click="refreshPeriods()">{{
            t(prefix + 'retry')
          }}</UButton></template
        >
      </UAlert>
      <UAlert
        v-else-if="!visiblePeriods.length"
        icon="i-lucide-clock"
        color="neutral"
        variant="outline"
        :title="t(prefix + 'nothingToSend')"
      />
      <div v-else class="space-y-3">
        <UCard
          v-for="period in visiblePeriods"
          :key="`${period.workspaceClientId}/${period.startsOn}`"
          :ui="{ body: 'p-4 sm:p-4' }"
        >
          <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <UAvatar :src="period.clientAvatar || undefined" :alt="period.clientName" size="sm" />
                <h4 class="min-w-0 font-semibold break-words">{{ period.clientName }}</h4>
                <UBadge
                  :color="
                    period.canSend
                      ? 'success'
                      : period.availableCount || period.outstandingCount
                        ? 'warning'
                        : 'neutral'
                  "
                  variant="subtle"
                  >{{ t(prefix + periodStatus(period)) }}</UBadge
                >
              </div>
              <p class="text-sm text-muted">
                {{ dateLabel(period.startsOn) }} – {{ dateLabel(period.endsOn) }} ·
                {{ t(prefix + 'intervals.' + period.interval) }}
              </p>
              <p class="text-sm font-medium">
                {{
                  t(prefix + 'unsentHours', {
                    hours: (period.totalMinutes / 60).toLocaleString(locale, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    })
                  })
                }}
              </p>
              <p v-if="period.outstandingCount" class="text-sm text-warning">
                {{ t(prefix + 'outstanding', { count: period.outstandingCount }) }}
              </p>
              <p
                v-if="
                  period.reviewEnabled && !period.hasReviewers && (period.availableCount || period.outstandingCount)
                "
                class="text-sm text-warning"
              >
                {{ t(prefix + 'noReviewers') }}
              </p>
              <p
                v-if="
                  period.reviewEnabled &&
                  period.availableCount &&
                  !period.canSend &&
                  !period.outstandingCount &&
                  period.hasReviewers
                "
                class="text-sm text-muted"
              >
                {{ t(prefix + 'periodOpen') }}
              </p>
              <p v-if="!period.reviewEnabled" class="text-sm text-muted">{{ t(prefix + 'reviewDisabled') }}</p>
              <details v-if="period.outstandingEntries.length" class="pt-1 text-sm">
                <summary class="cursor-pointer text-muted">{{ t(prefix + 'outstandingDetails') }}</summary>
                <ul class="mt-2 space-y-1 text-muted">
                  <li v-for="entry in period.outstandingEntries" :key="entry.id">
                    {{ dateLabel(entry.date) }} · {{ entry.person }}
                  </li>
                </ul>
              </details>
            </div>
            <UButton
              v-if="period.canSend"
              class="shrink-0 self-start whitespace-nowrap"
              :disabled="busy"
              icon="i-lucide-send"
              @click="begin('SEND', null, period)"
              >{{ t(prefix + 'send') }}</UButton
            >
          </div>
        </UCard>
      </div>
    </section>
    <div v-if="!clientSide" class="space-y-2 border-t border-default pt-6">
      <h3 class="flex items-center gap-2 text-lg font-semibold">
        <UIcon name="i-lucide-clipboard-check" class="size-5 shrink-0 text-primary" aria-hidden="true" />
        {{ t(prefix + 'sentTitle') }}
      </h3>
    </div>
    <PortalListToolbar
      v-if="requestsForMonth.length"
      v-model:search="search"
      :search-placeholder="t(prefix + 'filter')"
      :filters="requestFilters"
      :filter-values="{ status: status === 'ALL' ? undefined : status }"
      :sort-options="sortOptions"
      :sort-by="sortBy"
      :sort-dir="sortDir"
      @filter="(_key, value) => (status = value || 'ALL')"
      @sort="sortBy = $event"
      @toggle-direction="sortDir = sortDir === 'asc' ? 'desc' : 'asc'"
    />
    <UAlert
      v-if="!error && !filtered.length"
      icon="i-lucide-inbox"
      color="neutral"
      variant="outline"
      :title="t(prefix + (requestsForMonth.length ? 'noMatches' : clientSide ? 'empty' : 'monthRequestsEmpty'))"
    />
    <UCard v-for="request in visible" :id="`request-${request.id}`" :key="request.id">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2">
            <UAvatar
              :src="(clientSide ? request.supplierAvatar : request.clientAvatar) || undefined"
              :alt="clientSide ? request.supplierName : request.clientName"
              size="sm"
            />
            <h3 class="min-w-0 font-semibold break-words">
              {{ clientSide ? request.supplierName : request.clientName }}
            </h3>
          </div>
          <p>
            {{ dateLabel(request.startsOn) }} – {{ dateLabel(request.endsOn) }}
            <template v-if="!request.legacySubmissionId">
              · {{ t(prefix + 'revision', { number: request.revision }) }}</template
            >
          </p>
          <p>
            {{ t(prefix + 'hours', { hours: (request.totalMinutes / 60).toFixed(2) }) }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UBadge :color="statusColors[request.status]" variant="subtle">{{
            t(prefix + 'statuses.' + request.status)
          }}</UBadge>
          <UBadge v-if="request.supplementary" variant="outline">{{ t(prefix + 'supplementary') }}</UBadge>
          <UBadge v-if="request.replacesId" variant="outline">{{ t(prefix + 'replacement') }}</UBadge>
        </div>
      </div>
      <div v-if="!clientSide && request.status === 'WITHDRAWN'" class="mt-3 flex flex-wrap gap-2">
        <UButton
          v-for="entry in request.submissions"
          :key="entry.submissionId"
          :disabled="busy"
          variant="outline"
          @click="reopen(entry.submissionId)"
          >{{ t(prefix + 'reopen', { person: entry.person }) }}</UButton
        >
      </div>
      <p v-if="request.message" class="mt-2 whitespace-pre-wrap">{{ request.message }}</p>
      <div class="mt-3 flex flex-wrap gap-2">
        <UButton variant="outline" @click="detail(request)">{{ t(prefix + 'details') }}</UButton>
        <template v-if="clientSide && request.status === 'PENDING'">
          <UButton @click="begin('APPROVE', request)">{{ t(prefix + 'approve') }}</UButton>
          <UButton color="warning" variant="outline" @click="begin('DISPUTE', request)">{{
            t(prefix + 'dispute')
          }}</UButton>
        </template>
        <UButton
          v-if="!clientSide && !request.legacySubmissionId && request.status !== 'WITHDRAWN'"
          color="warning"
          variant="outline"
          @click="begin('WITHDRAW', request)"
          >{{ t(prefix + 'withdraw') }}</UButton
        >
      </div>
    </UCard>
    <UPagination v-if="filtered.length > 10" v-model:page="page" :total="filtered.length" :items-per-page="10" />
    <UModal
      v-if="open"
      v-model:open="open"
      :title="t(prefix + { SEND: 'send', APPROVE: 'approve', DISPUTE: 'dispute', WITHDRAW: 'withdraw' }[action])"
    >
      <template #body>
        <UForm novalidate :state="state" :schema="schema" class="space-y-4" @submit="submit">
          <p v-if="action === 'SEND' && selectedPeriod" class="text-sm">
            <strong>{{ selectedPeriod.clientName }}</strong
            ><br />
            {{ dateLabel(selectedPeriod.startsOn) }} – {{ dateLabel(selectedPeriod.endsOn) }} ·
            {{ t(prefix + 'hours', { hours: (selectedPeriod.totalMinutes / 60).toFixed(2) }) }}
          </p>
          <p v-if="action === 'WITHDRAW'">{{ t(prefix + 'confirmWithdraw') }}</p>
          <UFormField name="comment" :label="t(prefix + (action === 'SEND' ? 'message' : 'comment'))"
            ><UTextarea v-model="state.comment" class="w-full"
          /></UFormField>
          <div class="flex justify-end gap-2">
            <UButton variant="outline" @click="open = false">{{ t(prefix + 'cancel') }}</UButton
            ><UButton type="submit" :loading="busy">{{ t(prefix + 'confirm') }}</UButton>
          </div>
        </UForm>
      </template>
    </UModal>
    <UModal
      v-if="detailsOpen"
      v-model:open="detailsOpen"
      :title="t(prefix + 'entries')"
      :ui="{ content: 'max-w-4xl', body: 'p-0 sm:p-0' }"
    >
      <template #body>
        <div v-if="detailPending" class="flex justify-center p-8" role="status" :aria-label="t('common.loading')">
          <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
        </div>
        <div v-else-if="detailError" class="p-5">
          <UAlert color="error" :title="t(prefix + 'error')" />
        </div>
        <TimesheetsClientTimesheetDetail
          v-else-if="selected"
          flat
          :entity-name="clientSide ? selected.supplierName : selected.clientName"
          :entity-avatar="clientSide ? selected.supplierAvatar : selected.clientAvatar"
          :period-starts-on="selected.startsOn"
          :period-ends-on="selected.endsOn"
          :person-label="selectedPeople"
          :total-minutes="selectedTotalMinutes"
          :subtitle-suffix="!selected.legacySubmissionId ? t(prefix + 'revision', { number: selected.revision }) : ''"
          :status-label="t(prefix + 'statuses.' + selected.status)"
          :status-color="statusColors[selected.status]"
          :extra-badges="selectedExtraBadges"
          :message="selected.message"
          :entries="selected.entries"
          :timeline="selectedTimeline"
        >
          <template v-if="selected.replacesIds.length" #extra>
            <div class="border-t border-default px-5 py-3 text-sm text-muted">
              {{ t(prefix + 'replacement') }}:
              <button
                v-for="id in selected.replacesIds"
                :key="id"
                type="button"
                class="mr-2 cursor-pointer text-primary underline"
                @click="openReplacement(id)"
              >
                {{ t(prefix + 'revision', { number: requests?.find((r) => r.id === id)?.revision ?? id }) }}
              </button>
            </div>
          </template>
          <template
            v-if="
              (clientSide && selected.status === 'PENDING') ||
              (!clientSide && !selected.legacySubmissionId && selected.status !== 'WITHDRAWN')
            "
            #footer
          >
            <template v-if="clientSide">
              <UButton color="neutral" variant="outline" :disabled="busy" @click="begin('DISPUTE', selected)">
                {{ t('features.timesheets.clientPortal.dispute') }}
              </UButton>
              <UButton icon="i-lucide-check" :loading="busy" @click="begin('APPROVE', selected)">
                {{ t('features.timesheets.clientPortal.approve') }}
              </UButton>
            </template>
            <UButton v-else color="warning" variant="outline" :disabled="busy" @click="begin('WITHDRAW', selected)">
              {{ t(prefix + 'withdraw') }}
            </UButton>
          </template>
        </TimesheetsClientTimesheetDetail>
      </template>
    </UModal>
  </section>
</template>
