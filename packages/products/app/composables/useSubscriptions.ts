import type { RenewalPage } from '../../shared/subscription-renewals'
import type { SubscriptionAccount, ChangePreview } from '../../shared/subscription-account'
import type { AdminOverview, AdminRow } from '../../shared/subscription-admin'
import {
  usePaginatedResource,
  type PaginatedResult
} from '@nuxt-customer-portal/core/app/composables/usePaginatedResource'

export function useSubscriptions() {
  const request = useRequestFetch()
  const url = '/api/products/admin/subscriptions'
  return {
    account: (locale: string, plan: string) =>
      request<SubscriptionAccount, string>('/api/products/subscriptions', { query: { locale, plan } }),
    change: (body: object) =>
      request<ChangePreview, string>('/api/products/subscriptions/change', { method: 'POST', body }),
    action: (action: 'free' | 'checkout' | 'method', body: object) =>
      request<{ url?: string }, string>('/api/products/subscriptions/' + action, { method: 'POST', body }),
    overview: (locale: string) => request<AdminOverview, string>(url + '/overview', { query: { locale } }),
    administer: (body: object) => request<unknown, string>(url, { method: 'POST', body }),
    renewals: (query: Record<string, unknown>, signal: AbortSignal) =>
      request<RenewalPage, string>(url + '/renewals', { query, signal }),
    list: () =>
      usePaginatedResource<AdminRow, Record<string, unknown>>({
        getKey: (r) => r.id,
        fetchPage: ({ filters, page, signal }) =>
          request<PaginatedResult<AdminRow>, string>(url, { query: { ...filters, page }, signal })
      })
  }
}
