<script setup lang="ts">
import { z } from 'zod'
import type { ClientApprovalFeedStatus } from '@nuxt-customer-portal/timesheets/shared/types/timesheet'
import type { ClientTimesheetDetailBadge } from '../../../components/TimesheetsClientTimesheetDetail.vue'

type BadgeColor = 'success' | 'error' | 'warning' | 'neutral'

const route = useRoute()
const { t } = useI18n()
const api = useTimesheets()
const toast = useToast()

const approvalId = computed(() => String(route.params.id))
const backTo = computed(() => {
  const value = typeof route.query.returnTo === 'string' ? route.query.returnTo : ''
  return value === '/timesheets/approvals' || value.startsWith('/timesheets/approvals?')
    ? value
    : '/timesheets/approvals'
})

const {
  data: item,
  pending,
  error,
  refresh
} = await useAsyncData(
  `client-timesheet-approval-${approvalId.value}`,
  () => api.clientApprovalDetail(approvalId.value),
  {
    watch: [approvalId]
  }
)

const reviewOpen = ref(false)
const reviewAction = ref<'APPROVE' | 'DISPUTE'>('DISPUTE')
const reviewComment = ref('')
const saving = ref(false)

const reviewState = computed(() => ({ comment: reviewComment.value }))
const reviewSchema = computed(() =>
  z.object({
    comment: reviewAction.value === 'DISPUTE' ? z.string().trim().min(1).max(2000) : z.string().trim().max(2000)
  })
)

const openReview = (action: 'APPROVE' | 'DISPUTE') => {
  reviewAction.value = action
  reviewComment.value = ''
  reviewOpen.value = true
}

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

const extraBadges = computed<ClientTimesheetDetailBadge[]>(() => [
  ...(item.value?.supplementary
    ? [{ label: t('features.timesheets.reviewPeriods.supplementary'), variant: 'outline' as const }]
    : []),
  ...(item.value?.replacesId
    ? [{ label: t('features.timesheets.reviewPeriods.replacement'), variant: 'outline' as const }]
    : [])
])

const submitReview = async () => {
  if (!item.value) {
    return
  }
  saving.value = true
  try {
    if (item.value.kind === 'period_request') {
      await api.reviewClientRequest(item.value.id, {
        action: reviewAction.value,
        version: item.value.version,
        comment: reviewComment.value
      })
    } else if (item.value.submissionId) {
      await api.reviewClientSlice(item.value.workspaceClientId, item.value.submissionId, {
        action: reviewAction.value,
        expectedVersion: item.value.version,
        comment: reviewComment.value
      })
    }
    reviewOpen.value = false
    reviewComment.value = ''
    await refresh()
    toast.add({
      title: t(
        reviewAction.value === 'APPROVE'
          ? 'features.timesheets.approvals.approvedMessage'
          : 'features.timesheets.approvals.disputedMessage'
      ),
      color: 'success'
    })
  } catch {
    await refresh()
    toast.add({
      title: t('features.timesheets.approvals.conflictTitle'),
      description: t('features.timesheets.approvals.conflictDescription'),
      color: 'error'
    })
  } finally {
    saving.value = false
  }
}

useSeoMeta({
  title: () =>
    item.value
      ? `${item.value.supplierName} · ${t('features.timesheets.approvals.title')}`
      : t('features.timesheets.approvals.title')
})
</script>

<template>
  <TimesheetsPageShell class="h-full min-h-0 overflow-y-auto">
    <div class="space-y-5">
      <div>
        <UButton :to="backTo" icon="i-lucide-arrow-left" color="neutral" variant="ghost">
          {{ t('features.timesheets.approvals.back') }}
        </UButton>
      </div>

      <div v-if="pending" class="flex justify-center py-12" role="status">
        <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
        <span class="sr-only">{{ t('features.timesheets.approvals.loading') }}</span>
      </div>

      <UAlert
        v-else-if="error || !item"
        color="error"
        icon="i-lucide-circle-alert"
        :title="t('features.timesheets.approvals.notFound')"
        variant="outline"
      />

      <TimesheetsClientTimesheetDetail
        v-else
        :entity-name="item.supplierName"
        :entity-avatar="item.supplierAvatar"
        :period-starts-on="item.periodStartsOn"
        :period-ends-on="item.periodEndsOn"
        :person-label="item.personLabel"
        :total-minutes="item.totalMinutes"
        :subtitle-suffix="
          item.revision ? t('features.timesheets.reviewPeriods.revision', { number: item.revision }) : ''
        "
        :status-label="statusLabel(item.status)"
        :status-color="statusColor(item.status)"
        :extra-badges="extraBadges"
        :message="item.message"
        :entries="item.entries"
        :timeline="item.timeline"
      >
        <template #alert>
          <UAlert
            v-if="item.status === 'PENDING' && !item.canAct && item.canManageReviewers && !item.hasReviewers"
            color="warning"
            icon="i-lucide-triangle-alert"
            :title="t('features.timesheets.approvals.noReviewers')"
            :description="t('features.timesheets.approvals.noReviewersDescription')"
            class="m-5"
            variant="outline"
          >
            <template #actions>
              <UButton
                :to="`/timesheets/approvals/reviewers?supplier=${item.workspaceClientId}`"
                size="sm"
                color="warning"
              >
                {{ t('features.timesheets.approvals.assignReviewers') }}
              </UButton>
            </template>
          </UAlert>
        </template>

        <template v-if="item.replacesIds.length" #extra>
          <div class="border-t border-default px-5 py-3 text-sm text-muted">
            {{ t('features.timesheets.reviewPeriods.replacement') }}:
            <NuxtLink
              v-for="id in item.replacesIds"
              :key="id"
              :to="{ path: `/timesheets/approvals/${encodeURIComponent(id)}`, query: route.query }"
              class="mr-2 text-primary underline"
            >
              {{ id }}
            </NuxtLink>
          </div>
        </template>

        <template v-if="item.canAct" #footer>
          <UButton color="neutral" variant="outline" :disabled="saving" @click="openReview('DISPUTE')">
            {{ t('features.timesheets.clientPortal.dispute') }}
          </UButton>
          <UButton icon="i-lucide-check" :loading="saving" @click="openReview('APPROVE')">
            {{ t('features.timesheets.clientPortal.approve') }}
          </UButton>
        </template>
      </TimesheetsClientTimesheetDetail>

      <UModal
        v-if="reviewOpen && item"
        v-model:open="reviewOpen"
        :title="t(`features.timesheets.clientPortal.${reviewAction === 'APPROVE' ? 'approve' : 'dispute'}`)"
      >
        <template #body>
          <UForm :schema="reviewSchema" :state="reviewState" novalidate class="space-y-4" @submit="submitReview">
            <UFormField
              name="comment"
              :label="
                t(
                  reviewAction === 'APPROVE'
                    ? 'features.timesheets.submissions.remark'
                    : 'features.timesheets.clientPortal.comment'
                )
              "
              :required="reviewAction === 'DISPUTE'"
            >
              <UTextarea v-model="reviewComment" :rows="4" class="w-full" />
            </UFormField>
            <div class="flex justify-end gap-2">
              <UButton color="neutral" variant="outline" @click="reviewOpen = false">
                {{ t('features.timesheets.reviewPeriods.cancel') }}
              </UButton>
              <UButton type="submit" :loading="saving" :color="reviewAction === 'APPROVE' ? 'success' : 'error'">
                {{ t(`features.timesheets.clientPortal.${reviewAction === 'APPROVE' ? 'approve' : 'dispute'}`) }}
              </UButton>
            </div>
          </UForm>
        </template>
      </UModal>
    </div>
  </TimesheetsPageShell>
</template>
