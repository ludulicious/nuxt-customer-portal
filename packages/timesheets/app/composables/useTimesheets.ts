import type {
  ActivityTypeDto,
  ApprovalQueueItemDto,
  ClientOrganizationOptionDto,
  ClientDto,
  ProjectDto,
  TeamMemberDto,
  TimesheetBootstrapDto,
  TimesheetReportDto,
  TimeEntryDto,
  ClientAccessMode,
  ClientTimesheetsDto,
  ClientWorkspaceDto,
  ClientReviewerDto,
  ClientReviewerSupplierDto,
  ClientApprovalFeedDetailDto,
  ClientApprovalFilterOptionsDto,
  ClientApprovalSupplierOptionDto,
  TimesheetsDashboardDto,
  TimesheetsSetupStatusDto,
  InternalApprovalConfigurationDto,
  InternalApprovalQueueDto
} from '@nuxt-customer-portal/timesheets/shared/types/timesheet'

export interface TimesheetsAdminBootstrap {
  providerOrganization: { organizationId: string; name: string }
  settings: {
    timerRoundingMinutes?: number
    currency: string
    timezone: string
    weekStartsOn: number
    internalApprovalsEnabled: boolean
  }
  clients: ClientDto[]
  availableClientOrganizations: ClientOrganizationOptionDto[]
  projects: ProjectDto[]
  activities: ActivityTypeDto[]
  team: TeamMemberDto[]
  approvals: ApprovalQueueItemDto[]
  setupStatus: TimesheetsSetupStatusDto
}
export interface OrganizationTimesheetCapabilities {
  workspaceEnabled: boolean
  clientOf: Array<{ workspaceOrganizationId: string; workspaceName: string; accessMode: ClientAccessMode }>
}

export const useTimesheets = () => {
  const approvalEmailContext = (submissionId: string, clientOrganizationId?: string) =>
    $fetch<import('@nuxt-customer-portal/timesheets/shared/types/timesheet').ApprovalEmailContextDto, string>(
      `/api/timesheets/submissions/${submissionId}/approval-email`,
      { query: { clientOrganizationId } }
    )
  const resendApprovalEmail = (
    submissionId: string,
    input: import('zod').infer<
      typeof import('@nuxt-customer-portal/timesheets/shared/approval-email').approvalEmailResendSchema
    >
  ) =>
    $fetch<{ sent: number; failed: number; sending: number }, string>(
      `/api/timesheets/submissions/${submissionId}/approval-email`,
      { method: 'POST', body: input }
    )
  const refreshApprovalState = async () => {
    if (import.meta.client) {
      window.dispatchEvent(new Event('timesheets:capabilities-refresh'))
    }
    // Invalidate cached dashboard data even when its widgets are not mounted.
    clearNuxtData('timesheets-dashboard')
    await refreshNuxtData('timesheets-dashboard')
  }
  const bootstrap = (week?: string) =>
    $fetch<TimesheetBootstrapDto, string>('/api/timesheets/bootstrap', { query: { week } })
  const dashboard = () => $fetch<TimesheetsDashboardDto, string>('/api/timesheets/dashboard')
  const internalApprovalQueue = (contextOnly = false) =>
    $fetch<InternalApprovalQueueDto, string>('/api/timesheets/internal-approvals', { query: { contextOnly } })
  const internalApprovalConfiguration = () =>
    $fetch<InternalApprovalConfigurationDto, string>('/api/timesheets/admin/internal-approvals')
  const updateInternalApprovalWorkspace = (enabled: boolean) =>
    $fetch<unknown, string>('/api/timesheets/admin/internal-approvals', { method: 'PATCH', body: { enabled } })
  const updateInternalApprovalMember = (userId: string, input: { required: boolean; approverUserIds: string[] }) =>
    $fetch<unknown, string>(`/api/timesheets/admin/internal-approvals/${userId}`, { method: 'PUT', body: input })
  const setupStatus = () => $fetch<TimesheetsSetupStatusDto, string>('/api/timesheets/setup-status')

  const createEntry = (input: {
    projectId: string
    activityTypeId: string
    entryDate: string
    durationMinutes: number
    note?: string | null
  }) => $fetch<TimeEntryDto, string>('/api/timesheets/entries', { method: 'POST', body: input })

  const updateEntry = (
    id: string,
    input: Partial<{
      projectId: string
      activityTypeId: string
      entryDate: string
      durationMinutes: number
      note: string | null
    }>
  ) => $fetch<TimeEntryDto, string>(`/api/timesheets/entries/${id}`, { method: 'PATCH', body: input })

  const deleteEntry = (id: string) =>
    $fetch<unknown, string>(`/api/timesheets/entries/${id}`, { method: 'DELETE' as never })

  const startTimer = (input: { projectId: string; activityTypeId: string; entryDate: string; note?: string | null }) =>
    $fetch<TimeEntryDto, string>('/api/timesheets/timer', { method: 'POST', body: input })

  const stopTimer = () => $fetch<TimeEntryDto, string>('/api/timesheets/timer', { method: 'DELETE' as never })

  const submitWeek = (id: string, cutoffDate: string, comment?: string) =>
    $fetch<unknown, string>(`/api/timesheets/weeks/${id}/submissions`, {
      method: 'POST',
      body: { cutoffDate, comment }
    })
  const replyClientSubmission = (id: string, clientOrganizationId: string, expectedVersion: number, reply?: string) =>
    $fetch<unknown, string>(`/api/timesheets/submissions/${id}/client-reply`, {
      method: 'POST',
      body: { clientOrganizationId, expectedVersion, reply }
    })
  const resubmitSubmission = (id: string, reply?: string) =>
    $fetch<unknown, string>(`/api/timesheets/submissions/${id}/resubmit`, { method: 'POST', body: { reply } })

  const adminBootstrap = (section?: string) =>
    $fetch<TimesheetsAdminBootstrap, string>('/api/timesheets/admin/bootstrap', {
      query: section ? { section } : undefined
    })
  const createClient = (
    input: { mode: 'link'; organizationId: string } | { mode: 'create'; name: string; slug: string }
  ) => $fetch<unknown, string>('/api/timesheets/admin/clients', { method: 'POST', body: input })
  const getClientDeletionEligibility = (id: string) =>
    $fetch<{ clientId: string; clientName: string; canDelete: boolean }, string>(
      `/api/timesheets/admin/clients/${id}/deletion`
    )
  const deleteClient = (id: string, clientName: string) =>
    $fetch<unknown, string>(`/api/timesheets/admin/clients/${id}`, {
      method: 'DELETE' as never,
      body: { clientName }
    })
  const updateClientAccess = (id: string, accessMode: ClientAccessMode) =>
    $fetch<unknown, string>(`/api/timesheets/admin/clients/${id}`, { method: 'PATCH', body: { accessMode } })
  const getOrganizationTimesheetCapabilities = (organizationId: string) =>
    $fetch<OrganizationTimesheetCapabilities, string>(
      `/api/timesheets/admin/organization-capabilities/${organizationId}`
    )
  const updateOrganizationTimesheetCapabilities = (organizationId: string, input: { workspaceEnabled: boolean }) =>
    $fetch<unknown, string>(`/api/timesheets/admin/organization-capabilities/${organizationId}`, {
      method: 'PATCH',
      body: input
    })
  const clientWorkspaces = () => $fetch<ClientWorkspaceDto[], string>('/api/timesheets/client/workspaces')
  const clientApprovalMembers = () =>
    $fetch<Array<{ id: string; name: string }>, string>('/api/timesheets/client/approval-members')
  const clientApprovalFilters = () =>
    $fetch<ClientApprovalFilterOptionsDto, string>('/api/timesheets/client/approvals/filters')
  const clientApprovalDetail = (id: string) =>
    $fetch<ClientApprovalFeedDetailDto, string>(`/api/timesheets/client/approvals/${encodeURIComponent(id)}`)
  const clientApprovalSuppliers = () =>
    $fetch<ClientApprovalSupplierOptionDto[], string>('/api/timesheets/client/approval-suppliers')
  const clientSupplierOptions = () =>
    $fetch<ClientApprovalSupplierOptionDto[], string>('/api/timesheets/client/supplier-options')
  const clientReviewerSuppliers = () =>
    $fetch<ClientReviewerSupplierDto[], string>('/api/timesheets/client/reviewer-suppliers')
  const clientTimesheets = (workspaceClientId: string) =>
    $fetch<ClientTimesheetsDto, string>(`/api/timesheets/client/${workspaceClientId}`)
  const reviewClientSlice = async (
    workspaceClientId: string,
    submissionId: string,
    input: { action: 'APPROVE' | 'DISPUTE'; expectedVersion: number; comment?: string | null }
  ) => {
    const result = await $fetch<unknown, string>(
      `/api/timesheets/client/${workspaceClientId}/reviews/${submissionId}`,
      {
        method: 'POST',
        body: input
      }
    )
    await refreshApprovalState()
    return result
  }
  const reviewClientRequest = async (
    id: string,
    input: { action: 'APPROVE' | 'DISPUTE'; version: number; comment?: string }
  ) => {
    const result = await $fetch<unknown, string>(`/api/timesheets/client/review-requests/${encodeURIComponent(id)}`, {
      method: 'POST',
      body: input
    })
    await refreshApprovalState()
    return result
  }
  const clientReviewers = (workspaceClientId: string) =>
    $fetch<ClientReviewerDto[], string>(`/api/timesheets/client/${workspaceClientId}/reviewers`)
  const setClientReviewer = (workspaceClientId: string, userId: string, assigned: boolean) =>
    $fetch<unknown, string>(`/api/timesheets/client/${workspaceClientId}/reviewers`, {
      method: 'PUT',
      body: { userId, assigned }
    })
  const createActivity = (input: { name: string; billable: boolean }) =>
    $fetch<unknown, string>('/api/timesheets/admin/activities', { method: 'POST', body: input })
  const updateActivity = (id: string, input: Partial<{ name: string; billable: boolean; active: boolean }>) =>
    $fetch<unknown, string>(`/api/timesheets/admin/activities/${id}`, { method: 'PATCH', body: input })
  const getActivityDeletionEligibility = (id: string) =>
    $fetch<{ activityId: string; activityName: string; canDelete: boolean }, string>(
      `/api/timesheets/admin/activities/${id}/deletion`
    )
  const deleteActivity = (id: string, activityName: string) =>
    $fetch<unknown, string>(`/api/timesheets/admin/activities/${id}`, {
      method: 'DELETE' as never,
      body: { activityName }
    })
  const createProject = (input: {
    clientOrganizationId: string
    name: string
    code?: string | null
    budgetMinutes?: number | null
    budgetMinor?: number | null
    activityTypeIds: string[]
  }) => $fetch<{ id: string }, string>('/api/timesheets/admin/projects', { method: 'POST', body: input })
  const getProject = (id: string) => $fetch<ProjectDto, string>(`/api/timesheets/admin/projects/${id}`)
  const updateProject = (id: string, input: Record<string, unknown>) =>
    $fetch<unknown, string>(`/api/timesheets/admin/projects/${id}`, { method: 'PATCH', body: input })
  const getProjectDeletionEligibility = (id: string) =>
    $fetch<{ projectId: string; projectName: string; canDelete: boolean }, string>(
      `/api/timesheets/admin/projects/${id}/deletion`
    )
  const deleteProject = (id: string, projectName: string) =>
    $fetch<unknown, string>(`/api/timesheets/admin/projects/${id}`, {
      method: 'DELETE' as never,
      body: { projectName }
    })
  const setTeamTariff = (userId: string, hourlyRateMinor: number) =>
    $fetch<unknown, string>('/api/timesheets/admin/tariffs', {
      method: 'PUT',
      body: { userId, hourlyRateMinor }
    })
  const updateTeamMemberSettings = (
    userId: string,
    input: { canEnterTime: boolean; defaultHourlyRateMinor: number | null }
  ) => $fetch<unknown, string>(`/api/timesheets/admin/team/${userId}`, { method: 'PUT', body: input })
  const updateSettings = (input: { currency?: string; timezone?: string; timerRoundingMinutes?: number }) =>
    $fetch<unknown, string>('/api/timesheets/admin/settings', { method: 'PATCH', body: input })
  const reviewSubmission = async (id: string, action: 'APPROVE' | 'REJECT' | 'REOPEN', comment?: string | null) => {
    const result = await $fetch<unknown, string>(`/api/timesheets/internal-approvals/${id}`, {
      method: 'POST',
      body: { action, comment }
    })
    await refreshApprovalState()
    return result
  }
  const getReport = (query: Record<string, string | undefined>) =>
    $fetch<TimesheetReportDto, string>('/api/timesheets/admin/report', { query })

  return {
    approvalEmailContext,
    resendApprovalEmail,
    bootstrap,
    dashboard,
    internalApprovalQueue,
    internalApprovalConfiguration,
    updateInternalApprovalWorkspace,
    updateInternalApprovalMember,
    setupStatus,
    createEntry,
    updateEntry,
    deleteEntry,
    startTimer,
    stopTimer,
    submitWeek,
    resubmitSubmission,
    replyClientSubmission,
    adminBootstrap,
    createClient,
    getClientDeletionEligibility,
    deleteClient,
    updateClientAccess,
    getOrganizationTimesheetCapabilities,
    updateOrganizationTimesheetCapabilities,
    clientWorkspaces,
    clientApprovalSuppliers,
    clientApprovalMembers,
    clientApprovalFilters,
    clientApprovalDetail,
    clientSupplierOptions,
    clientReviewerSuppliers,
    clientTimesheets,
    reviewClientSlice,
    reviewClientRequest,
    clientReviewers,
    setClientReviewer,
    createActivity,
    updateActivity,
    getActivityDeletionEligibility,
    deleteActivity,
    createProject,
    getProject,
    updateProject,
    getProjectDeletionEligibility,
    deleteProject,
    setTeamTariff,
    updateTeamMemberSettings,
    updateSettings,
    reviewSubmission,
    getReport
  }
}
