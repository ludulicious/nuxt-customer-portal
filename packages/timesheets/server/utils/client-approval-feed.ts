import {
  buildClientApprovalFeedPage,
  mapReviewRequestDetailToFeedDetail,
  mapSubmissionApprovalToFeedDetail
} from '../../shared/client-approval-feed'
import type { ClientApprovalFeedDetailDto, ClientApprovalFilterOptionsDto } from '../../shared/types/timesheet'
import { listReviewRequests, listReviewRequestSummaries } from './client-review-requests'
import { listClientApprovals, listClientApprovalSuppliers } from './timesheet-repository'
import type { ClientApprovalFeedQuery } from './timesheet-validation'

export const listClientApprovalFeedPage = async (
  clientOrganizationId: string,
  actorUserId: string,
  isAdmin: boolean,
  query: ClientApprovalFeedQuery
) => {
  const [requests, approvals] = await Promise.all([
    listReviewRequestSummaries(clientOrganizationId, actorUserId, true, isAdmin),
    listClientApprovals(clientOrganizationId, actorUserId, isAdmin)
  ])
  return buildClientApprovalFeedPage(requests, approvals.items, query)
}

export const getClientApprovalFeedItem = async (
  clientOrganizationId: string,
  actorUserId: string,
  isAdmin: boolean,
  id: string
): Promise<ClientApprovalFeedDetailDto | null> => {
  const [request] = await listReviewRequests(clientOrganizationId, actorUserId, true, isAdmin, { id })
  if (request) {
    return mapReviewRequestDetailToFeedDetail(request)
  }
  const approvals = await listClientApprovals(clientOrganizationId, actorUserId, isAdmin)
  const submission = approvals.items.find((item) => item.id === id)
  return submission ? mapSubmissionApprovalToFeedDetail(submission) : null
}

export const listClientApprovalFilterOptions = async (
  clientOrganizationId: string,
  actorUserId: string,
  isAdmin: boolean
): Promise<ClientApprovalFilterOptionsDto> => {
  const [requests, approvals, suppliers] = await Promise.all([
    listReviewRequests(clientOrganizationId, actorUserId, true, isAdmin),
    listClientApprovals(clientOrganizationId, actorUserId, isAdmin),
    listClientApprovalSuppliers(clientOrganizationId, actorUserId, isAdmin)
  ])
  const members = new Map<string, { id: string; name: string }>()
  for (const item of approvals.items) {
    if (item.userId && item.person) {
      members.set(item.userId, { id: item.userId, name: item.person })
    }
  }
  for (const request of requests) {
    for (const entry of request.entries) {
      if (entry.personId && entry.person) {
        members.set(entry.personId, { id: entry.personId, name: entry.person })
      }
    }
  }
  return {
    members: [...members.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    suppliers
  }
}
