import type { EmailCopy, WorkflowInput, WorkflowTrigger } from './validation'

export type Locale = 'en' | 'nl'
export interface Contact {
  id: string
  email: string
  name: string
  locale: Locale
  status: 'pending' | 'confirmed' | 'unsubscribed' | 'suppressed'
  customer: boolean
  segments: string[]
  workflows: string[]
}
export interface Segment {
  id: string
  name: string
  recipients: number
}
export interface Workflow extends WorkflowInput {
  id: string
  revision: number
  paused: boolean
  enrolled: number
  triggers: WorkflowTrigger[]
}
export interface Broadcast {
  id: string
  name: string
  segment: string
  recipients: number
  createdAt: string
}
export interface Delivery {
  id: string
  email: string
  kind: 'confirmation' | 'workflow' | 'broadcast'
  status: 'queued' | 'accepted' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'skipped'
  error: string | null
  createdAt: string
}
export interface Sender {
  configured: boolean
  email: string
  name: string
  address: string
}
export interface MarketingPage<T> {
  items: T[]
  total: number
  page: number
}
export type EmailSnapshot = EmailCopy & { format?: 'markdown' }
export interface MarketingEmail {
  id: string
  name: string
  revision: number
  copy: EmailSnapshot
}
export type MarketingEmailOption = Pick<MarketingEmail, 'id' | 'name'>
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
  count: number
  emailRevision: number
  messages: Partial<Record<Locale, MarketingEmailPreview>>
}
export type WorkflowStep = WorkflowInput['steps'][number]
export interface CheckoutTriggerForm {
  id: string
  name: string
  archived: boolean
  questions: { id: string; label: Record<Locale, string> }[]
}
export type StoredWorkflowStep = { waitMinutes: number; copy: EmailSnapshot; action?: WorkflowStep['action'] }
