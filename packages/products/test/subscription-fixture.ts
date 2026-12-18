import type { Agreement } from '../shared/agreement'
import { newPlan } from '../shared/subscriptions'

export const example: Agreement = {
  terms: {
    ...newPlan(),
    family: 'care',
    productId: 'pro',
    title: 'Pro',
    version: '1',
    amount: 12000,
    currency: 'EUR',
    taxBehavior: 'inclusive',
    taxCode: 'txcd_10000000',
    interval: 'year',
    rights: ['support']
  },
  status: 'active',
  start: '2025-01-01T00:00:00Z',
  end: '2026-01-01T00:00:00Z',
  trialUsed: false
}
