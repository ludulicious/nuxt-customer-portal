import { z } from 'zod'
import type { Broadcast, Contact, MarketingEmail, Purpose, Segment, SignupForm, Workflow } from './types'

export const marketingResourceSchema = z.enum([
  'contacts',
  'workflows',
  'signup-forms',
  'segments',
  'emails',
  'purposes',
  'broadcasts'
])
export type MarketingResource = z.infer<typeof marketingResourceSchema>

export interface MarketingRecords {
  contacts: Contact
  workflows: Workflow
  'signup-forms': SignupForm
  segments: Segment
  emails: MarketingEmail
  purposes: Purpose
  broadcasts: Broadcast
}

export type MarketingDetail = {
  [Resource in MarketingResource]: {
    resource: Resource
    record: Resource extends 'contacts' ? Contact & { isSelf: boolean } : MarketingRecords[Resource]
  }
}[MarketingResource]
