import type { ClientReviewInterval } from '../client-review-periods'

export interface ReviewEntrySnapshot {
  id: string
  date: string
  weekStartsOn: string
  personId: string
  person: string
  project: string
  activity: string
  minutes: number
  note: string | null
  billable: boolean
  rate: number
  currency: string
  submissionId: string
}
export interface ClientReviewRequestDto {
  legacySubmissionId?: string
  id: string
  workspaceClientId: string
  clientAvatar?: string | null
  clientName: string
  supplierAvatar?: string | null
  supplierName: string
  startsOn: string
  endsOn: string
  revision: number
  status: 'PENDING' | 'APPROVED' | 'DISPUTED' | 'WITHDRAWN' | 'AUTO_APPROVED'
  version: number
  supplementary: boolean
  replacesId: string | null
  replacesIds: string[]
  message: string | null
  entries: Array<
    Omit<ReviewEntrySnapshot, 'billable' | 'rate' | 'currency'> &
      Partial<Pick<ReviewEntrySnapshot, 'billable' | 'rate' | 'currency'>>
  >
  history: Array<{ action: string; actor: string; actorId: string; comment: string | null; createdAt: string }>
}
export interface ClientReviewPeriodDto {
  timeTrackingEnabled: boolean
  workspaceClientId: string
  clientAvatar?: string | null
  clientName: string
  startsOn: string
  endsOn: string
  interval: ClientReviewInterval
  totalMinutes: number
  outstandingEntries: Array<{ id: string; date: string; person: string }>
  outstandingCount: number
  availableCount: number
  reviewEnabled: boolean
  hasReviewers: boolean
  canSend: boolean
}

export interface ClientTimesheetSettingsDto {
  earliestStartingMonth: string | null
  canChangeCurrentMonth: boolean
  accessMode: 'DISABLED' | 'VIEW' | 'REVIEW'
  reviewInterval: ClientReviewInterval
  scheduledReviewInterval: ClientReviewInterval | null
  reviewIntervalEffectiveOn: string | null
  reviewStartsOn: string
}

export interface ClientReviewRequestSummaryDto extends Omit<ClientReviewRequestDto, 'entries' | 'history'> {
  totalMinutes: number
  people: string[]
  personIds?: string[]
  submissions: Array<{ submissionId: string; person: string }>
  reviewerUserId: string | null
  reviewerName?: string | null
  reviewedAt: string | null
}
