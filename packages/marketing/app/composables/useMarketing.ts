import type { LetterTemplate, TemplateContent } from '../../shared/letter-design'
import type { MarketingTemplate, MarketingTemplateInput } from '../../shared/email-templates'
import type { VisualStyle, VisualStyleInput } from '../../shared/visual-styles'
import type {
  EmailKind,
  BroadcastInput,
  EditContactInput,
  EmailCopy,
  MarketingEmailInput,
  PurposeInput,
  PurposeListQuery,
  SendBroadcastInput,
  SenderInput,
  SignupFormInput,
  WorkflowDraftInput
} from '../../shared/validation'
import type {
  AppointmentSchedulePreview,
  AppointmentSchedulePreviewInput,
  ScheduleEmailPreview,
  ScheduleEmailPreviewInput
} from '../../shared/appointment-schedule-preview'
import type {
  CheckoutTriggerForm,
  AppointmentProduct,
  Broadcast,
  BroadcastPreview,
  Contact,
  ConsentHistoryEntry,
  ContactWorkflowProgress,
  Delivery,
  Locale,
  MarketingEmail,
  MarketingEmailOption,
  MarketingEmailPreview,
  MarketingEmailSettings,
  MarketingPage,
  Purpose,
  SequenceSummary,
  Segment,
  SignupForm,
  SignupFormOption,
  Sender,
  Workflow
} from '../../shared/types'
import type { CheckoutMarketingOptions } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type { MarketingDetail, MarketingResource } from '../../shared/records'

type Resource = {
  'signup-forms': SignupForm
  contacts: Contact & { isSelf: boolean }
  segments: Segment
  workflows: Workflow
  sequences: SequenceSummary
  broadcasts: Broadcast
  emails: MarketingEmail
  deliveries: Delivery
}
const path = '/api/marketing/admin'
export const useMarketing = () => ({
  templates: (kind?: EmailKind, status: 'active' | 'archived' = 'active') =>
    $fetch<MarketingTemplate[], string>(path + '/templates', {
      query: { ...(kind ? { kind } : {}), ...(status === 'archived' ? { status } : {}) }
    }),
  template: (id: string) => $fetch<MarketingTemplate, string>(`${path}/templates/${encodeURIComponent(id)}`),
  createTemplate: (body: MarketingTemplateInput) =>
    $fetch<MarketingTemplate, string>(path + '/templates', { method: 'POST', body }),
  updateTemplate: (id: string, body: MarketingTemplateInput) =>
    $fetch<MarketingTemplate, string>(`${path}/templates/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  archiveTemplate: (id: string) =>
    $fetch<MarketingTemplate, string>(`${path}/templates/${encodeURIComponent(id)}/archive`, { method: 'POST' }),
  restoreTemplate: (id: string) =>
    $fetch<MarketingTemplate, string>(`${path}/templates/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  deleteTemplate: (id: string) =>
    $fetch<{ id: string }, string>(`${path}/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  visualStyles: (status: 'active' | 'archived' = 'active') =>
    $fetch<VisualStyle[], string>(path + '/visual-styles', {
      query: status === 'archived' ? { status } : undefined
    }),
  visualStyle: (id: string) => $fetch<VisualStyle, string>(`${path}/visual-styles/${encodeURIComponent(id)}`),
  createVisualStyle: (body: VisualStyleInput) =>
    $fetch<VisualStyle, string>(path + '/visual-styles', { method: 'POST', body }),
  updateVisualStyle: (id: string, body: VisualStyleInput) =>
    $fetch<VisualStyle, string>(`${path}/visual-styles/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  archiveVisualStyle: (id: string) =>
    $fetch<VisualStyle, string>(`${path}/visual-styles/${encodeURIComponent(id)}/archive`, { method: 'POST' }),
  restoreVisualStyle: (id: string) =>
    $fetch<VisualStyle, string>(`${path}/visual-styles/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  deleteVisualStyle: (id: string) =>
    $fetch<{ id: string }, string>(`${path}/visual-styles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  templateContent: (kind: LetterTemplate) =>
    $fetch<TemplateContent, string>(path + '/template-content', { query: { kind } }),
  record: (resource: MarketingResource, id: string) =>
    $fetch<MarketingDetail, string>(`${path}/${resource}/${encodeURIComponent(id)}`),
  list: <Key extends keyof Resource>(resource: Key, query: { search: string; page: number }) =>
    $fetch<MarketingPage<Resource[Key]>, string>(`${path}/${resource}`, { query }),
  options: () =>
    $fetch<Omit<CheckoutMarketingOptions, 'purposes'> & { purposes: Pick<Purpose, 'id' | 'name' | 'label'>[] }, string>(
      `${path}/options`
    ),
  emailOptions: () => $fetch<MarketingEmailOption[], string>(`${path}/email-options`),
  appointmentProducts: () => $fetch<{ products: AppointmentProduct[] | null }, string>(`${path}/appointment-products`),
  checkoutTriggerForms: () => $fetch<CheckoutTriggerForm[], string>(`${path}/checkout-trigger-forms`),
  signupFormOptions: () => $fetch<SignupFormOption[], string>(`${path}/signup-form-options`),
  saveSignupForm: (body: SignupFormInput, id?: string) =>
    $fetch<SignupForm, string>(id ? `${path}/signup-forms/${id}` : `${path}/signup-forms`, {
      method: id ? 'PUT' : 'POST',
      body
    }),
  emailSettings: () => $fetch<MarketingEmailSettings, string>(`${path}/email-settings`),
  purposes: (query: PurposeListQuery, signal?: AbortSignal) =>
    $fetch<MarketingPage<Purpose>, string>(`${path}/purposes`, { query, signal }),
  savePurpose: (body: PurposeInput, id?: string) =>
    $fetch<Purpose, string>(id ? `${path}/purposes/${id}` : `${path}/purposes`, { method: id ? 'PUT' : 'POST', body }),
  saveEmail: (body: MarketingEmailInput, id?: string) =>
    $fetch<MarketingEmail, string>(id ? `${path}/emails/${id}` : `${path}/emails`, {
      method: id ? 'PUT' : 'POST',
      body
    }),
  previewEmail: (body: EmailCopy[Locale] & { kind: EmailKind; locale: Locale }) =>
    $fetch<MarketingEmailPreview, string>(`${path}/email-preview`, { method: 'POST', body }),
  settings: () => $fetch<Sender, string>(`${path}/settings`),
  saveSettings: (body: SenderInput) => $fetch<Sender, string>(`${path}/settings`, { method: 'PUT', body }),
  saveSegment: (name: string, id?: string) =>
    $fetch<Segment, string>(id ? `${path}/segments/${id}` : `${path}/segments`, {
      method: id ? 'PUT' : 'POST',
      body: { name }
    }),
  editContact: (contactId: string, body: EditContactInput) =>
    $fetch<{ segmentIds: string[] }, string>(`${path}/contacts/${contactId}/edit`, { method: 'POST', body }),
  contactActivity: (contactId: string, signal?: AbortSignal) =>
    $fetch<{ history: ConsentHistoryEntry[]; workflows: ContactWorkflowProgress[] }, string>(
      `${path}/contacts/${contactId}/activity`,
      { signal }
    ),
  inviteToTopic: (contactId: string, purposeId: string) =>
    $fetch<{ queued: boolean }, string>(`${path}/contacts/${contactId}/invite`, {
      method: 'POST',
      body: { purposeId }
    }),
  enroll: (id: string, contactId: string) =>
    $fetch<{ enrolled: boolean }, string>(`${path}/workflows/${id}/enroll`, { method: 'POST', body: { contactId } }),
  saveWorkflow: (body: WorkflowDraftInput, intent: 'draft' | 'publish' | 'save', id?: string) =>
    $fetch<Workflow, string>(id ? `${path}/workflows/${id}` : `${path}/workflows`, {
      method: id ? 'PUT' : 'POST',
      body: { ...body, draft: intent === 'draft', publish: intent === 'publish' }
    }),
  pauseWorkflow: (id: string, paused: boolean) =>
    $fetch<unknown, string>(`${path}/workflows/${id}/pause`, { method: 'POST', body: { paused } }),
  workflowDeletion: (id: string) =>
    $fetch<{ name: string; canDelete: boolean }, string>(`${path}/workflows/${id}/deletion`),
  deleteWorkflow: (id: string, name: string) =>
    $fetch<{ success: boolean }, string>(`${path}/workflows/${id}`, { method: 'DELETE', body: { name } }),
  archiveWorkflow: (id: string) =>
    $fetch<{ id: string }, string>(`${path}/workflows/${id}/archive`, { method: 'POST' }),
  setWorkflowDownloadSection: (id: string, inDownloadSection: boolean) =>
    $fetch<{ id: string }, string>(`${path}/workflows/${id}/section`, { method: 'POST', body: { inDownloadSection } }),
  previewAppointmentSchedule: (body: AppointmentSchedulePreviewInput) =>
    $fetch<AppointmentSchedulePreview, string>(`${path}/appointment-schedule-preview`, { method: 'POST', body }),
  previewScheduledEmail: (body: ScheduleEmailPreviewInput) =>
    $fetch<ScheduleEmailPreview, string>(`${path}/appointment-schedule-email-preview`, { method: 'POST', body }),
  previewBroadcast: (body: BroadcastInput) =>
    $fetch<BroadcastPreview, string>(`${path}/preview`, { method: 'POST', body }),
  sendBroadcast: (body: SendBroadcastInput) =>
    $fetch<{ id: string; recipients: number }, string>(`${path}/broadcasts`, { method: 'POST', body })
})

export function useMarketingRecordLink(resource: MarketingResource) {
  const route = useRoute()
  return (id: string, edit = false) => ({
    path: `/admin/marketing/${resource}/${encodeURIComponent(id)}`,
    query: { returnTo: route.fullPath, ...(edit ? { edit: 'true' } : {}) }
  })
}

export function useMarketingCollection<Key extends keyof Resource>(
  resource: Key,
  filters?: () => Record<string, string | undefined>
) {
  const api = useMarketing()
  const route = useRoute()
  const router = useRouter()
  const query = computed(() => ({
    ...filters?.(),
    search: typeof route.query.search === 'string' ? route.query.search.slice(0, 120) : '',
    page: Math.max(1, Number(route.query.page) || 1)
  }))
  const search = ref(query.value.search)
  watch(
    () => query.value.search,
    (value) => {
      search.value = value
    }
  )
  watchDebounced(
    search,
    (value) => {
      if (value.trim() !== query.value.search) {
        void router.replace({ query: { ...route.query, search: value.trim() || undefined, page: undefined } })
      }
    },
    { debounce: 250 }
  )
  const result = useAsyncData(`marketing:${resource}`, () => api.list(resource, query.value), { watch: [query] })
  const setPage = (page: number) => router.replace({ query: { ...route.query, page: page === 1 ? undefined : page } })
  const { data, pending, error, refresh } = result
  return { data, pending, error, refresh, search, setPage, query }
}
