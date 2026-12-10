import { z } from 'zod'
import type { Contact, ContactWorkflowProgress, Delivery, SequenceSummary } from './types'
import type { EmailKind } from './validation'
import type { VisualStyleFieldType } from './visual-styles'

export type MarketingBadgeColor = 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error'

export const marketingColorPresets = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#f97316',
  '#d97706',
  '#10b981',
  '#14b8a6',
  '#0ea5e9',
  '#3b82f6'
] as const

const hexPattern = /^#[0-9a-fA-F]{6}$/

export const badgeColorSchema = z.preprocess(
  (value) => (typeof value === 'string' && !value.trim() ? null : value),
  z
    .string()
    .trim()
    .regex(hexPattern)
    .transform((value) => value.toLowerCase())
    .nullable()
    .optional()
)

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && hexPattern.test(value.trim())
}

export function contactRoleBadgeColor(contact: Pick<Contact, 'customer' | 'client'>): MarketingBadgeColor {
  if (contact.customer) {
    return 'success'
  }
  if (contact.client) {
    return 'primary'
  }
  return 'info'
}

export function contactStatusBadgeColor(status: Contact['status']): MarketingBadgeColor {
  switch (status) {
    case 'confirmed':
      return 'success'
    case 'pending':
      return 'warning'
    case 'unsubscribed':
    case 'suppressed':
      return 'error'
    default:
      return 'secondary'
  }
}

export function workflowStatusBadgeColor(status: SequenceSummary['status']): MarketingBadgeColor {
  switch (status) {
    case 'published':
      return 'success'
    case 'paused':
    case 'archived':
      return 'warning'
    default:
      return 'info'
  }
}

export function publishedBadgeColor(published: boolean): MarketingBadgeColor {
  return published ? 'success' : 'info'
}

export function deliveryStatusBadgeColor(status: Delivery['status'] | 'waiting' | (string & {})): MarketingBadgeColor {
  switch (status) {
    case 'delivered':
    case 'accepted':
      return 'success'
    case 'failed':
    case 'bounced':
    case 'complained':
      return 'error'
    case 'skipped':
      return 'warning'
    default:
      return 'info'
  }
}

export function workflowRunStateBadgeColor(state: ContactWorkflowProgress['state']): MarketingBadgeColor {
  switch (state) {
    case 'completed':
      return 'success'
    case 'active':
      return 'primary'
    case 'paused':
      return 'warning'
    case 'stopped':
      return 'error'
  }
}

export function emailKindBadgeColor(kind: EmailKind): MarketingBadgeColor {
  switch (kind) {
    case 'marketing':
      return 'info'
    case 'appointment':
      return 'secondary'
    case 'topic-invitation':
      return 'warning'
  }
}

export function visualStyleFieldBadgeColor(type: VisualStyleFieldType): MarketingBadgeColor {
  switch (type) {
    case 'text':
      return 'info'
    case 'image':
      return 'success'
    case 'color':
      return 'secondary'
  }
}
