<script setup lang="ts">
import { formatTimesheetPeriod } from '@nuxt-customer-portal/timesheets/shared/timesheet-dates'
import type {
  ClientApprovalFeedItemDto,
  ClientApprovalFeedStatus
} from '@nuxt-customer-portal/timesheets/shared/types/timesheet'

type BadgeColor = 'success' | 'error' | 'warning' | 'neutral'

const { t, locale } = useI18n()
const route = useRoute()
const api = useTimesheets()

const linkedId =
  typeof route.query.request === 'string' && route.query.request
    ? route.query.request
    : typeof route.query.review === 'string' && route.query.review
      ? route.query.review
      : null

if (linkedId) {
  await navigateTo(`/timesheets/approvals/${encodeURIComponent(linkedId)}`, { replace: true })
}

const listing = useTimesheetsAdminList<ClientApprovalFeedItemDto>({
  endpoint: '/api/timesheets/client/approvals/feed',
  filterKeys: ['status', 'userId', 'workspaceClientId'],
  defaultSort: 'actionable',
  defaultSortDir: 'desc'
})
const { data: filterOptions } = await useAsyncData('timesheet-client-approval-filters', api.clientApprovalFilters)

const initialScrollTop = Number(route.query.scroll) > 0 ? Number(route.query.scroll) : 0
const listScrollTop = ref(initialScrollTop)

const showSupplierFilter = computed(
  () => (filterOptions.value?.suppliers.length ?? 0) > 1 || Boolean(listing.filters.workspaceClientId)
)

const filters = computed(() => [
  {
    key: 'status',
    placeholder: t('features.timesheets.approvals.statusFilter'),
    items: [
      { label: t('features.timesheets.approvals.allStatuses'), value: undefined },
      { label: t('features.timesheets.approvals.pending'), value: 'PENDING' },
      { label: t('features.timesheets.clientPortal.approved'), value: 'APPROVED' },
      { label: t('features.timesheets.clientPortal.disputed'), value: 'DISPUTED' },
      { label: t('features.timesheets.reviewPeriods.statuses.WITHDRAWN'), value: 'WITHDRAWN' }
    ]
  },
  ...(showSupplierFilter.value
    ? [
        {
          key: 'workspaceClientId',
          placeholder: t('features.timesheets.approvals.supplierFilter'),
          items: [
            { label: t('features.timesheets.approvals.allSuppliers'), value: undefined },
            ...(filterOptions.value?.suppliers ?? []).map((supplier) => ({
              label: supplier.name,
              value: supplier.id
            }))
          ]
        }
      ]
    : []),
  {
    key: 'userId',
    placeholder: t('features.timesheets.internalApprovals.memberFilter'),
    items: [
      { label: t('features.timesheets.internalApprovals.allMembers'), value: undefined },
      ...(filterOptions.value?.members ?? []).map((member) => ({
        label: member.name,
        value: member.id
      }))
    ]
  }
])

const sortOptions = computed(() => [
  { label: t('features.timesheets.approvals.sortActionable'), value: 'actionable' },
  { label: t('features.timesheets.approvals.sortPeriod'), value: 'periodStartsOn' },
  ...(showSupplierFilter.value
    ? [{ label: t('features.timesheets.approvals.sortSupplier'), value: 'supplierName' }]
    : []),
  { label: t('features.timesheets.approvals.sortPerson'), value: 'person' },
  { label: t('features.timesheets.approvals.sortHours'), value: 'totalMinutes' },
  { label: t('features.timesheets.approvals.sortStatus'), value: 'status' }
])

const hours = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
const batchPeriod = (from: string, to: string) => formatTimesheetPeriod(from, to, locale.value)
const statusColor = (status: ClientApprovalFeedStatus): BadgeColor =>
  status === 'APPROVED' || status === 'AUTO_APPROVED'
    ? 'success'
    : status === 'DISPUTED'
      ? 'error'
      : status === 'WITHDRAWN'
        ? 'neutral'
        : 'warning'
const statusLabel = (status: ClientApprovalFeedStatus) =>
  status === 'PENDING'
    ? t('features.timesheets.approvals.pending')
    : status === 'WITHDRAWN'
      ? t('features.timesheets.reviewPeriods.statuses.WITHDRAWN')
      : t(`features.timesheets.clientPortal.${status.toLowerCase()}`)

const returnPath = computed(() => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(route.query)) {
    if (typeof value === 'string' && value && !['scroll', 'request', 'review'].includes(key)) {
      params.set(key, value)
    }
  }
  if (listScrollTop.value > 0) {
    params.set('scroll', String(Math.round(listScrollTop.value)))
  }
  const suffix = params.toString()
  return suffix ? `/timesheets/approvals?${suffix}` : '/timesheets/approvals'
})

const detailTo = (item: Pick<ClientApprovalFeedItemDto, 'id'>) => ({
  path: `/timesheets/approvals/${encodeURIComponent(item.id)}`,
  query: returnPath.value !== '/timesheets/approvals' ? { returnTo: returnPath.value } : undefined
})

useSeoMeta({ title: () => t('features.timesheets.approvals.title') })
await listing.load()
</script>

<template>
  <TimesheetsPageShell class="flex h-full min-h-0 flex-col overflow-hidden">
    <header class="shrink-0 border-b border-default pb-5">
      <div class="flex items-center gap-2">
        <UIcon name="i-lucide-stamp" class="size-6 shrink-0 text-primary" />
        <h1 class="text-2xl font-semibold text-highlighted">
          {{ t('features.timesheets.approvals.title') }}
        </h1>
      </div>
      <p class="mt-1 hidden text-sm text-muted sm:block">
        {{ t('features.timesheets.approvals.subtitle') }}
      </p>
    </header>
    <section class="flex min-h-0 flex-1 flex-col gap-5 pt-5">
      <TimesheetsAdminListToolbar
        v-model:search="listing.search.value"
        class="shrink-0"
        :filters="filters"
        :filter-values="listing.filters"
        :sort-options="sortOptions"
        :sort-by="listing.sortBy.value"
        :sort-dir="listing.sortDir.value"
        @filter="listing.setFilter"
        @sort="listing.sortBy.value = $event"
        @toggle-direction="listing.toggleSortDir"
      />
      <TimesheetsAdminPaginatedList
        class="min-h-0 flex-1"
        :pagination="listing.pagination.value"
        :pending="listing.pending.value"
        :loading-next="listing.loadingNextPage.value"
        :loading-previous="listing.loadingPreviousPage.value"
        :has-next="listing.hasNextPage.value"
        :has-previous="listing.hasPreviousPage.value"
        :initial-scroll-top="initialScrollTop"
        @next="listing.loadNext"
        @previous="listing.loadPrevious"
        @page="listing.goToPage"
        @scroll="listScrollTop = $event"
      >
        <UAlert v-if="listing.error.value" color="error" :title="t('features.timesheets.dashboard.error')" />
        <div v-else-if="listing.pending.value && !listing.items.value.length" class="space-y-3">
          <USkeleton v-for="index in 3" :key="index" class="h-24 w-full" />
        </div>
        <UAlert
          v-else-if="!listing.items.value.length"
          icon="i-lucide-search-x"
          :title="t('features.timesheets.approvals.emptyFiltered')"
          :description="t('features.timesheets.approvals.emptyFilteredDescription')"
          variant="outline"
        />
        <div v-else class="grid gap-3">
          <UCard v-for="item in listing.items.value" :key="item.id" class="transition-colors hover:ring-primary/50">
            <NuxtLink
              :to="detailTo(item)"
              class="grid gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:grid-cols-2 sm:items-center xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_max-content_auto]"
            >
              <div class="min-w-0">
                <p class="flex items-center gap-2 font-medium">
                  <UAvatar v-if="item.supplierAvatar" :src="item.supplierAvatar" :alt="item.supplierName" size="2xs" />
                  <UIcon v-else name="i-lucide-building-2" class="size-4 shrink-0 text-muted" />
                  <span class="truncate">{{ item.supplierName }}</span>
                </p>
                <p v-if="item.personLabel" class="mt-1 flex items-center gap-2 text-sm text-muted">
                  <UIcon name="i-lucide-user-round" class="size-4 shrink-0" />
                  <span class="truncate">{{ item.personLabel }}</span>
                </p>
              </div>
              <div>
                <p class="flex items-center gap-2 text-sm font-medium">
                  <UIcon name="i-lucide-calendar-days" class="size-4 shrink-0 text-muted" />
                  {{ batchPeriod(item.periodStartsOn, item.periodEndsOn) }}
                </p>
                <p class="mt-1 flex items-center gap-2 text-xs text-muted">
                  <UIcon name="i-lucide-clock-3" class="size-4 shrink-0" />
                  {{ t('features.timesheets.approvals.totalHours', { hours: hours(item.totalMinutes) }) }}
                </p>
              </div>
              <div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <UBadge :color="statusColor(item.status)" variant="subtle" class="whitespace-nowrap">
                    {{ statusLabel(item.status) }}
                  </UBadge>
                  <UBadge v-if="item.supplementary" variant="outline" size="sm">
                    {{ t('features.timesheets.reviewPeriods.supplementary') }}
                  </UBadge>
                  <UBadge v-if="item.replacesId" variant="outline" size="sm">
                    {{ t('features.timesheets.reviewPeriods.replacement') }}
                  </UBadge>
                </div>
                <p v-if="item.reviewerName" class="mt-2 flex items-center gap-1 text-xs text-muted">
                  <UIcon name="i-lucide-user-check" class="size-3.5 shrink-0" />{{ item.reviewerName }}
                </p>
              </div>
              <div class="flex items-center justify-end gap-1.5 text-sm font-medium text-default">
                <span>
                  {{
                    item.canAct
                      ? t('features.timesheets.approvals.reviewTimesheet')
                      : t('features.timesheets.approvals.viewDetails')
                  }}
                </span>
                <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
              </div>
            </NuxtLink>
          </UCard>
        </div>
      </TimesheetsAdminPaginatedList>
    </section>
  </TimesheetsPageShell>
</template>
