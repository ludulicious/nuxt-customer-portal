import type { AdminOverview } from './subscription-admin'

export interface OrderMetrics {
  paid: number
  accepted: number
  pending: number
  failed: number
  expired: number
  recent: number
  amounts: { currency: string; amount: number; refunded: number; count: number }[]
}
export interface StoreOverview {
  mode: AdminOverview['mode']
  orders: OrderMetrics | null
  subscriptions: AdminOverview['metrics'] | null
}
