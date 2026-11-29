import type { EmailCopy, WorkflowInput } from './validation'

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
export type WorkflowStep = { waitMinutes: number; copy: EmailCopy }
