import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildClientApprovalFeedPage,
  formatApprovalPeopleLabel,
  mapReviewRequestDetailToFeedDetail
} from '../shared/client-approval-feed'
import { clientApprovalFeedQuerySchema } from '../server/utils/timesheet-validation'
import type { ClientReviewRequestDto, ClientReviewRequestSummaryDto } from '../shared/types/client-review-request'
import type { ClientApprovalItemDto } from '../shared/types/timesheet'

const makeRequest = (overrides: Partial<ClientReviewRequestSummaryDto> = {}): ClientReviewRequestSummaryDto => ({
  id: 'req-1',
  workspaceClientId: 'wc-1',
  clientName: 'Client A',
  supplierName: 'Sidekix',
  supplierAvatar: null,
  startsOn: '2026-11-01',
  endsOn: '2026-11-30',
  revision: 1,
  status: 'PENDING',
  version: 1,
  supplementary: false,
  replacesId: null,
  replacesIds: [],
  message: null,
  totalMinutes: 4800,
  people: ['Rob Schoenaker'],
  personIds: ['user-rob'],
  submissions: [],
  reviewerUserId: null,
  reviewerName: null,
  reviewedAt: null,
  ...overrides
})

const makeSubmission = (overrides: Partial<ClientApprovalItemDto> = {}): ClientApprovalItemDto => ({
  id: 'sub-1',
  userId: 'user-marcel',
  workspaceClientId: 'wc-1',
  supplierName: 'Sidekix',
  weeklyTimesheetId: 'week-1',
  submissionId: 'submission-1',
  weekStartsOn: '2026-08-31',
  periodStartsOn: '2026-09-01',
  periodEndsOn: '2026-09-02',
  person: 'Marcel Posdijk',
  totalMinutes: 720,
  status: 'APPROVED',
  version: 2,
  comment: null,
  reviewedAt: '2026-09-03T12:00:00.000Z',
  reviewerName: 'Duiker Posdijk',
  reviewerUserId: 'reviewer-1',
  hasReviewers: true,
  canAct: false,
  canManageReviewers: false,
  entries: [
    {
      id: 'entry-1',
      date: '2026-09-01',
      project: 'Portal',
      person: 'Marcel Posdijk',
      activity: 'Development',
      minutes: 720,
      note: 'Sprint work'
    }
  ],
  history: [],
  ...overrides
})

test('client approval feed unifies period requests and legacy submissions with pending items first', () => {
  const query = clientApprovalFeedQuerySchema.parse({})
  const page = buildClientApprovalFeedPage(
    [
      makeRequest({ id: 'req-approved', status: 'APPROVED', startsOn: '2026-11-01', endsOn: '2026-11-30' }),
      makeRequest({ id: 'req-pending', status: 'PENDING', startsOn: '2026-10-01', endsOn: '2026-10-31' })
    ],
    [
      makeSubmission({
        id: 'sub-approved',
        status: 'APPROVED',
        periodStartsOn: '2026-09-01',
        periodEndsOn: '2026-09-02'
      }),
      makeSubmission({
        id: 'sub-pending',
        status: 'PENDING',
        periodStartsOn: '2026-08-19',
        periodEndsOn: '2026-08-21',
        canAct: true
      })
    ],
    query
  )

  assert.equal(page.pagination.total, 4)
  assert.deepEqual(
    page.items.map((item) => item.id),
    ['req-pending', 'sub-pending', 'req-approved', 'sub-approved']
  )
})

test('client approval feed filters across both sources by member ID, status, supplier, and search', () => {
  const requests = [
    makeRequest({
      id: 'req-rob',
      workspaceClientId: 'wc-1',
      people: ['Rob Schoenaker', 'Jane Doe'],
      personIds: ['user-rob', 'user-jane'],
      status: 'PENDING'
    }),
    makeRequest({
      id: 'req-other',
      workspaceClientId: 'wc-2',
      supplierName: 'Other Supplier',
      people: ['Alex'],
      personIds: ['user-alex'],
      status: 'WITHDRAWN'
    })
  ]
  const submissions = [
    makeSubmission({ id: 'sub-rob', userId: 'user-rob', person: 'Rob Schoenaker', status: 'PENDING' })
  ]

  const byMember = buildClientApprovalFeedPage(
    requests,
    submissions,
    clientApprovalFeedQuerySchema.parse({ userId: 'user-rob', status: 'PENDING' })
  )
  assert.deepEqual(
    byMember.items.map((item) => item.id),
    ['req-rob', 'sub-rob']
  )

  const bySearch = buildClientApprovalFeedPage(
    requests,
    submissions,
    clientApprovalFeedQuerySchema.parse({ search: 'sprint work' })
  )
  assert.deepEqual(
    bySearch.items.map((item) => item.id),
    ['sub-rob']
  )

  const bySupplier = buildClientApprovalFeedPage(
    requests,
    submissions,
    clientApprovalFeedQuerySchema.parse({ workspaceClientId: 'wc-2', status: 'WITHDRAWN' })
  )
  assert.deepEqual(
    bySupplier.items.map((item) => item.id),
    ['req-other']
  )
})

test('formatApprovalPeopleLabel keeps single, pair, and multi-person summaries compact', () => {
  assert.equal(formatApprovalPeopleLabel([]), '')
  assert.equal(formatApprovalPeopleLabel(['Rob Schoenaker']), 'Rob Schoenaker')
  assert.equal(formatApprovalPeopleLabel(['Rob Schoenaker', 'Jane Doe']), 'Rob Schoenaker, Jane Doe')
  assert.equal(formatApprovalPeopleLabel(['Rob Schoenaker', 'Jane Doe', 'Marcel Posdijk']), 'Rob Schoenaker +2')
})

test('mapReviewRequestDetailToFeedDetail maps entries, totals, and SENT history events cleanly', () => {
  const request: ClientReviewRequestDto = {
    id: 'req-detail',
    workspaceClientId: 'wc-1',
    clientName: 'Client A',
    supplierName: 'Sidekix',
    startsOn: '2026-11-01',
    endsOn: '2026-11-30',
    revision: 2,
    status: 'PENDING',
    version: 3,
    supplementary: true,
    replacesId: 'req-prev',
    replacesIds: ['req-prev'],
    message: 'Please review November hours.',
    entries: [
      {
        id: 'e1',
        date: '2026-11-02',
        weekStartsOn: '2026-11-02',
        personId: 'u1',
        person: 'Rob Schoenaker',
        project: 'CCC Development',
        activity: 'Development',
        minutes: 480,
        note: 'API work',
        submissionId: 's1'
      },
      {
        id: 'e2',
        date: '2026-11-03',
        weekStartsOn: '2026-11-02',
        personId: 'u1',
        person: 'Rob Schoenaker',
        project: 'CCC Development',
        activity: 'Development',
        minutes: 240,
        note: null,
        submissionId: 's1'
      }
    ],
    history: [
      {
        action: 'SENT',
        actor: 'Marcel Posdijk',
        actorId: 'actor-1',
        comment: 'Ready for review',
        createdAt: '2026-12-01T10:00:00.000Z'
      }
    ]
  }

  const detail = mapReviewRequestDetailToFeedDetail(request)
  assert.equal(detail.kind, 'period_request')
  assert.equal(detail.totalMinutes, 720)
  assert.equal(detail.personLabel, 'Rob Schoenaker')
  assert.equal(detail.canAct, true)
  assert.equal(detail.revision, 2)
  assert.equal(detail.timeline.length, 1)
  assert.equal(detail.timeline[0]?.action, 'CLIENT_SUBMITTED')
  assert.equal(detail.timeline[0]?.actorName, 'Marcel Posdijk')
})
