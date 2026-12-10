import type { FormAnswerSnapshot, FormQuestion, PublicFormQuestion } from '@nuxt-customer-portal/core/shared/forms'
import type { SmtpSettingsSummary } from '@nuxt-customer-portal/core/shared/smtp'
import type {
  AppointmentWorkflowInput,
  CheckoutWorkflowInput,
  EmailCopy,
  EmailKind,
  PurposeInput,
  SignupFormInput,
  WorkflowInput,
  WorkflowTrigger
} from './validation'
import type { AppointmentTiming } from './workflow-timing'

export type Locale = 'en' | 'nl'
export interface SignupForm extends SignupFormInput {
  id: string
  slug: string
  revision: number
  questions: FormQuestion[]
}
export type SignupFormOption = Pick<SignupForm, 'id' | 'name' | 'purposeId' | 'questions'>
export interface PublicSignupForm {
  button?: string
  guide?: { askPhone: boolean; newsletter: string | null; newsletterId: string | null }
  locale: Locale
  languages: Locale[]
  title: string
  description: string
  topic: string
  revision: number
  questions: PublicFormQuestion[]
}
export interface Contact {
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
  id: string
  email: string
  name: string
  locale: Locale
  status: 'none' | 'pending' | 'confirmed' | 'unsubscribed' | 'suppressed'
  client: boolean
  customer: boolean
  purposes: string[]
  invitationBlocked: boolean
  withdrawnPurposes: string[]
  pendingInvitations: string[]
  segments: string[]
  workflows: string[]
}
export type ContactAction = 'edit' | 'invite' | 'enroll' | 'history' | 'progress'
export interface ConsentHistoryEntry {
  id: string
  kind: 'requested' | 'invited' | 'confirmed' | 'withdrawn' | 'suppressed'
  method:
    | 'checkout'
    | 'invitation'
    | 'signup-form'
    | 'unsubscribe-page'
    | 'email-client'
    | 'preferences'
    | 'admin'
    | 'bounce'
    | 'complaint'
    | 'provider'
    | 'legacy'
  topic: string | null
  occurredAt: string
  actor: string | null
  wording: string | null
  answers?: FormAnswerSnapshot[] | null
}
export interface ContactWorkflowProgress {
  id: string
  name: string
  kind: 'checkout' | 'appointment'
  state: 'active' | 'paused' | 'completed' | 'stopped'
  startedAt: string | null
  revision: number
  steps: {
    name: string | null
    type: WorkflowStep['action']['type']
    status: Delivery['status'] | 'waiting'
    dueAt: string | null
  }[]
}
export interface Segment {
  id: string
  name: string
  color: string | null
  members: number
}
export interface Purpose extends PurposeInput {
  confirmed?: number
  pending?: number
  uses?: string[]
  id: string
  color: string | null
  invitationEmailId: string | null
}
export interface MarketingOptions {
  segments: Pick<Segment, 'id' | 'name' | 'color'>[]
  purposes: Pick<Purpose, 'id' | 'name' | 'label' | 'color'>[]
  workflows: { id: string; name: string; purposeId: string | null }[]
}
interface WorkflowRecord {
  inDownloadSection: boolean
  id: string
  revision: number
  paused: boolean
  draft: boolean
  archived: boolean
  enrolled: number
}
export interface SequenceSummary {
  id: string
  name: string
  kind: 'guide' | 'appointment' | 'checkout'
  section: SequenceSummary['kind']
  revision: number
  status: 'draft' | 'paused' | 'published' | 'archived'
  count: number
  purpose: string | null
  purposeColor: string | null
}
export type Workflow = WorkflowRecord &
  (
    | (Omit<CheckoutWorkflowInput, 'purposeId' | 'kind'> & {
        kind: 'checkout'
        purposeId: string | null
        triggers: WorkflowTrigger[]
      })
    | AppointmentWorkflowInput
  )
export interface AppointmentProduct {
  id: string
  name: string
  active: boolean
}
export interface Broadcast {
  id: string
  name: string
  segment: string | null
  segmentColor: string | null
  delivered?: number
  failed?: number
  purpose: string | null
  purposeColor: string | null
  recipients: number
  createdAt: string
}
export interface Delivery {
  id: string
  email: string
  title?: string | null
  kind: 'guide' | 'confirmation' | 'topic-invitation' | 'workflow' | 'broadcast' | 'appointment' | 'segment' | 'wait'
  status: 'queued' | 'accepted' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'skipped'
  error: string | null
  createdAt: string
}
export interface Sender {
  configured: boolean
  provider: 'resend' | 'smtp'
  email: string
  name: string
  address: string
  hasApiKey: boolean
  hasWebhookSecret: boolean
  smtp: SmtpSettingsSummary
}
export interface MarketingPage<T> {
  items: T[]
  total: number
  page: number
}
export type EmailSnapshot = EmailCopy & { format?: 'markdown' }
export interface MarketingEmail {
  kind: EmailKind
  id: string
  name: string
  revision: number
  copy: EmailSnapshot
}
export type MarketingEmailOption = Pick<MarketingEmail, 'id' | 'name' | 'kind'>
export interface MarketingEmailSettings {
  languages: Locale[]
  defaultLocale: Locale
}
export interface MarketingEmailPreview {
  subject: string
  body: string
  html?: string
}
export interface BroadcastPreview {
  excluded?: number
  count: number
  emailRevision: number
  messages: Partial<Record<Locale, MarketingEmailPreview>>
}
export type WorkflowStep = WorkflowInput['steps'][number]
export interface CheckoutTriggerForm {
  id: string
  name: string
  archived: boolean
  questions: { id: string; purposeId: string | null; label: Record<Locale, string> }[]
}
export type StoredWorkflowStep =
  | (({ waitMinutes: number } | { timing: AppointmentTiming }) & {
      copy: EmailSnapshot
      action?: Extract<WorkflowStep['action'], { type: 'email' }>
    })
  | {
      waitMinutes: number
      action: Extract<WorkflowStep['action'], { type: 'add-to-segment' }>
      segmentName: string
    }
  | {
      waitMinutes: number
      action: Extract<WorkflowStep['action'], { type: 'wait' }>
    }

export interface EmailPreferences {
  topics: { id: string; label: string }[]
  fromSignup?: boolean
}
