import type { AdminOverview, AdminRow } from '../../shared/subscription-admin'
import {
  usePaginatedResource,
  type PaginatedResult
} from '@nuxt-customer-portal/core/app/composables/usePaginatedResource'
export function useSubscriptions() {
  const request = useRequestFetch()
  const url = '/api/products/admin/subscriptions'
  return {
    overview: (locale: string) => request<AdminOverview, string>(url + '/overview', { query: { locale } }),
    administer: (body: object) => request<unknown, string>(url, { method: 'POST', body }),
    list: () =>
      usePaginatedResource<AdminRow, Record<string, unknown>>({
        getKey: (r) => r.id,
        fetchPage: ({ filters, page, signal }) =>
          request<PaginatedResult<AdminRow>, string>(url, { query: { ...filters, page }, signal })
      })
  }
}
