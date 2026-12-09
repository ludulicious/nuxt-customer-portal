import type { ClientReviewRequestDto, ClientReviewRequestSummaryDto } from './types/client-review-request'
import type {
  ClientApprovalFeedDetailDto,
  ClientApprovalFeedItemDto,
  ClientApprovalItemDto,
  SubmissionHistoryEventDto,
  TimesheetsListResponse
} from './types/timesheet'

export interface ClientApprovalFeedFilterInput {
  search?: string
  userId?: string
  workspaceClientId?: string
  status?: 'PENDING' | 'APPROVED' | 'DISPUTED' | 'WITHDRAWN'
  sortBy: 'actionable' | 'periodStartsOn' | 'supplierName' | 'person' | 'status' | 'totalMinutes'
  sortDir: 'asc' | 'desc'
  page: number
  pageSize: number
}

const compareText = (left: string | null | undefined, right: string | null | undefined) =>
  (left ?? '').localeCompare(right ?? '', undefined, { sensitivity: 'base' })

const includes = (value: string | null | undefined, search: string) =>
  Boolean(value && value.toLocaleLowerCase().includes(search))

const direction = (value: number, sortDir: 'asc' | 'desc') => (sortDir === 'desc' ? -value : value)

export const formatApprovalPeopleLabel = (people: readonly string[]) => {
  const unique = [...new Set(people.map((name) => name.trim()).filter(Boolean))]
  if (!unique.length) {
    return ''
  }
  if (unique.length === 1) {
    return unique[0]!
  }
  if (unique.length === 2) {
    return `${unique[0]}, ${unique[1]}`
  }
  return `${unique[0]} +${unique.length - 1}`
}

export const mapReviewRequestSummaryToFeedItem = (
  request: ClientReviewRequestSummaryDto
): ClientApprovalFeedItemDto => {
  const people = [...new Set((request.people ?? []).filter(Boolean))]
  const personIds = [...new Set((request.personIds ?? []).filter(Boolean))]
  return {
    id: request.id,
    kind: 'period_request',
    workspaceClientId: request.workspaceClientId,
    supplierName: request.supplierName,
    supplierAvatar: request.supplierAvatar ?? null,
    periodStartsOn: request.startsOn,
    periodEndsOn: request.endsOn,
    people,
    personIds,
    personLabel: formatApprovalPeopleLabel(people),
    totalMinutes: request.totalMinutes,
    status: request.status,
    canAct: request.status === 'PENDING',
    canManageReviewers: false,
    hasReviewers: true,
    reviewerName: request.reviewerName ?? null,
    revision: request.legacySubmissionId ? null : request.revision,
    supplementary: request.supplementary,
    replacesId: request.replacesId,
    message: request.message
  }
}

export const mapSubmissionApprovalToFeedItem = (item: ClientApprovalItemDto): ClientApprovalFeedItemDto => ({
  id: item.id,
  kind: 'submission',
  workspaceClientId: item.workspaceClientId,
  supplierName: item.supplierName,
  supplierAvatar: null,
  periodStartsOn: item.periodStartsOn,
  periodEndsOn: item.periodEndsOn,
  people: item.person ? [item.person] : [],
  personIds: item.userId ? [item.userId] : [],
  personLabel: item.person,
  totalMinutes: item.totalMinutes,
  status: item.status,
  canAct: item.canAct,
  canManageReviewers: item.canManageReviewers,
  hasReviewers: item.hasReviewers,
  reviewerName: item.reviewerName,
  revision: null,
  supplementary: false,
  replacesId: null,
  message: item.comment
})

export const mapReviewRequestHistoryToTimeline = (
  requestId: string,
  history: ClientReviewRequestDto['history']
): SubmissionHistoryEventDto[] =>
  history.map((event, index) => ({
    id: `${requestId}-${index}`,
    action: event.action === 'SENT' ? 'CLIENT_SUBMITTED' : event.action,
    actorUserId: event.actorId,
    actorName: event.actor,
    actorImage: null,
    clientName: null,
    comment: event.comment,
    createdAt: event.createdAt
  }))

export const mapReviewRequestDetailToFeedDetail = (request: ClientReviewRequestDto): ClientApprovalFeedDetailDto => {
  const people = [...new Set(request.entries.map((entry) => entry.person).filter(Boolean))]
  const personIds = [...new Set(request.entries.map((entry) => entry.personId).filter(Boolean))]
  const totalMinutes = request.entries.reduce((sum, entry) => sum + entry.minutes, 0)
  const lastDecision = [...request.history].reverse().find((event) => ['APPROVED', 'DISPUTED'].includes(event.action))
  return {
    id: request.id,
    kind: 'period_request',
    workspaceClientId: request.workspaceClientId,
    supplierName: request.supplierName,
    supplierAvatar: request.supplierAvatar ?? null,
    periodStartsOn: request.startsOn,
    periodEndsOn: request.endsOn,
    people,
    personIds,
    personLabel: people.join(', '),
    totalMinutes,
    status: request.status,
    canAct: request.status === 'PENDING',
    canManageReviewers: false,
    hasReviewers: true,
    reviewerName: lastDecision?.actor ?? null,
    revision: request.legacySubmissionId ? null : request.revision,
    supplementary: request.supplementary,
    replacesId: request.replacesId,
    message: request.message,
    version: request.version,
    submissionId: request.legacySubmissionId ?? null,
    replacesIds: request.replacesIds,
    entries: request.entries.map((entry) => ({
      id: entry.id,
      date: entry.date,
      person: entry.person,
      project: entry.project,
      activity: entry.activity,
      minutes: entry.minutes,
      note: entry.note
    })),
    timeline: mapReviewRequestHistoryToTimeline(request.id, request.history)
  }
}

export const mapSubmissionApprovalToFeedDetail = (item: ClientApprovalItemDto): ClientApprovalFeedDetailDto => ({
  ...mapSubmissionApprovalToFeedItem(item),
  version: item.version,
  submissionId: item.submissionId,
  replacesIds: [],
  entries: item.entries,
  timeline: item.timeline ?? []
})

export const buildClientApprovalFeedPage = (
  requests: readonly ClientReviewRequestSummaryDto[],
  submissions: readonly ClientApprovalItemDto[],
  query: ClientApprovalFeedFilterInput
): TimesheetsListResponse<ClientApprovalFeedItemDto> => {
  const search = query.search?.trim().toLocaleLowerCase() ?? ''
  const entrySearchById = new Map(
    submissions.map((item) => [item.id, item.entries.flatMap((entry) => [entry.project, entry.activity, entry.note])])
  )
  const items = [
    ...requests.map(mapReviewRequestSummaryToFeedItem),
    ...submissions.map(mapSubmissionApprovalToFeedItem)
  ]
    .filter((item) => !query.userId || item.personIds.includes(query.userId))
    .filter((item) => !query.workspaceClientId || item.workspaceClientId === query.workspaceClientId)
    .filter((item) => !query.status || item.status === query.status)
    .filter(
      (item) =>
        !search ||
        [
          item.supplierName,
          ...item.people,
          item.reviewerName,
          item.message,
          item.periodStartsOn,
          item.periodEndsOn,
          ...(entrySearchById.get(item.id) ?? [])
        ].some((value) => includes(value, search))
    )
    .sort((a, b) => {
      if (query.sortBy === 'actionable') {
        const actionableDiff = Number(a.status !== 'PENDING') - Number(b.status !== 'PENDING')
        if (actionableDiff !== 0) {
          return actionableDiff
        }
        return (
          direction(compareText(a.periodStartsOn, b.periodStartsOn), query.sortDir) ||
          direction(compareText(a.periodEndsOn, b.periodEndsOn), query.sortDir) ||
          compareText(a.id, b.id)
        )
      }
      const primary =
        query.sortBy === 'supplierName'
          ? compareText(a.supplierName, b.supplierName)
          : query.sortBy === 'person'
            ? compareText(a.personLabel, b.personLabel)
            : query.sortBy === 'status'
              ? compareText(a.status, b.status)
              : query.sortBy === 'totalMinutes'
                ? a.totalMinutes - b.totalMinutes
                : compareText(a.periodStartsOn, b.periodStartsOn)
      return (
        direction(primary, query.sortDir) || compareText(b.periodStartsOn, a.periodStartsOn) || compareText(a.id, b.id)
      )
    })

  const total = items.length
  const pageCount = Math.max(1, Math.ceil(total / query.pageSize))
  const current = Math.min(Math.max(1, query.page), pageCount)
  const start = (current - 1) * query.pageSize
  return {
    items: items.slice(start, start + query.pageSize),
    pagination: { page: current, pageSize: query.pageSize, total, pageCount }
  }
}
