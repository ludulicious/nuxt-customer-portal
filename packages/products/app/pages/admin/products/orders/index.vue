<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import type { Order, Page } from '../../../../../shared/types'
import { formatMoney } from '../../../../../shared/money'
import { canFulfillOrderLine, requiresFulfillment } from '../../../../../shared/fulfillment'

const { t, locale } = useI18n()
const api = useProducts()
const toast = useToast()
const { copy } = useClipboard()
const route = useRoute()
const router = useRouter()
const result = ref<Page<Order>>()
const items = ref<Order[]>([])
const pending = ref(false)
const busyId = ref('')
const error = ref('')
const searchInput = ref(String(route.query.search || ''))
const listRoot = useTemplateRef('listRoot')
const topBoundary = useTemplateRef('topBoundary')
const bottomBoundary = useTemplateRef('bottomBoundary')
const scrollContainer = () => listRoot.value?.closest('[data-products-scroll]') as HTMLElement | null
let observer: IntersectionObserver | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined
let previousSignature = ''
let loaded = new Set<number>()

type ListPosition = { firstPage: number; lastPage: number; scrollTop: number }
const positionKey = () => `products:orders:position:${route.fullPath}`
function readPosition(): ListPosition | undefined {
  if (!import.meta.client) {
    return
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(positionKey()) || 'null') as ListPosition | null
    if (
      saved &&
      Number.isSafeInteger(saved.firstPage) &&
      saved.firstPage > 0 &&
      Number.isSafeInteger(saved.lastPage) &&
      saved.lastPage >= saved.firstPage &&
      Number.isFinite(saved.scrollTop) &&
      saved.scrollTop >= 0
    ) {
      return saved
    }
  } catch {
    // Storage can be unavailable; ordinary list navigation still works.
  }
}
onBeforeRouteLeave(() => {
  const scroll = scrollContainer()
  if (!scroll || !loaded.size) {
    return
  }
  try {
    sessionStorage.setItem(
      positionKey(),
      JSON.stringify({
        firstPage: Math.min(...loaded),
        lastPage: Math.max(...loaded),
        scrollTop: scroll.scrollTop
      } satisfies ListPosition)
    )
  } catch {
    // Storage can be unavailable; ordinary list navigation still works.
  }
})

const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const search = computed(() => String(route.query.search || ''))
const status = computed(() => String(route.query.status || 'all'))
const mode = computed(() => String(route.query.mode || 'all'))
const sortBy = computed(() => String(route.query.sortBy || 'createdAt'))
const sortDir = computed<'asc' | 'desc'>(() => (route.query.sortDir === 'asc' ? 'asc' : 'desc'))
const filtered = computed(() => Boolean(search.value || status.value !== 'all' || mode.value !== 'all'))
const statusColor = (value: Order['status']) => {
  if (value === 'paid') {
    return 'success'
  }
  if (value === 'failed') {
    return 'error'
  }
  if (value === 'expired') {
    return 'warning'
  }
  return 'neutral'
}
const amount = (order: Order) =>
  formatMoney(
    order.total ?? order.lines.reduce((sum, line) => sum + line.unit_amount * line.quantity, 0),
    order.lines[0]!.snapshot.price.currency,
    locale.value
  )
const productNames = (order: Order) => order.lines.map((line) => line.snapshot.title).join(', ')

function updateQuery(key: string, value: string) {
  return router.replace({ query: { ...route.query, [key]: value || undefined, page: undefined, scroll: undefined } })
}
function toolbarFilter(key: string, value: string | undefined) {
  return updateQuery(key, value === 'all' ? '' : value || '')
}
function clearFilters() {
  clearTimeout(searchTimer)
  searchInput.value = ''
  return router.replace({ query: {} })
}
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => updateQuery('search', value.trim()), 300)
})
watch(
  () => route.query.search,
  (value) => {
    if (String(value || '') !== searchInput.value.trim()) {
      clearTimeout(searchTimer)
      searchInput.value = String(value || '')
    }
  }
)

async function load(force = false, savedPosition?: ListPosition) {
  controller?.abort()
  const active = new AbortController()
  controller = active
  pending.value = true
  error.value = ''
  const signature = JSON.stringify({ ...route.query, page: undefined, scroll: undefined })
  const same = signature === previousSignature && !force
  try {
    const response = await api.orders({ ...route.query, page: page.value }, active.signal)
    const restoredPages = new Map([[response.pagination.page, response.items]])
    if (savedPosition) {
      // Restore the accumulated window before applying its absolute scroll offset.
      for (
        let value = savedPosition.firstPage;
        value <= Math.min(savedPosition.lastPage, response.pagination.totalPages);
        value++
      ) {
        if (value === response.pagination.page) {
          continue
        }
        const restored = await api.orders({ ...route.query, page: value }, active.signal)
        restoredPages.set(value, restored.items)
      }
    }
    if (active.signal.aborted) {
      return
    }
    const scroll = scrollContainer()
    const height = scroll?.scrollHeight ?? 0
    const prepend = same && loaded.size > 0 && page.value < Math.min(...loaded)
    result.value = response
    if (savedPosition) {
      items.value = Array.from(
        new Map(
          [...restoredPages]
            .sort(([a], [b]) => a - b)
            .flatMap(([, orders]) => orders)
            .map((order) => [order.id, order])
        ).values()
      )
      loaded = new Set(restoredPages.keys())
    } else if (same && !loaded.has(page.value) && (loaded.has(page.value - 1) || loaded.has(page.value + 1))) {
      items.value = Array.from(
        new Map(
          (prepend ? [...response.items, ...items.value] : [...items.value, ...response.items]).map((order) => [
            order.id,
            order
          ])
        ).values()
      )
    } else {
      items.value = response.items
      loaded = new Set()
    }
    loaded.add(page.value)
    previousSignature = signature
    await nextTick()
    if (prepend && scroll) {
      scroll.scrollTop += scroll.scrollHeight - height
    }
  } catch {
    if (!active.signal.aborted) {
      error.value = t('products.loadFailed')
    }
  } finally {
    if (!active.signal.aborted) {
      pending.value = false
    }
  }
}
watch(
  () => [route.fullPath, locale.value],
  () => {
    if (route.path === '/admin/products/orders') {
      return load()
    }
  }
)
const initialPosition = readPosition()
await load(false, initialPosition)
onMounted(() => {
  const scroll = scrollContainer()
  if (scroll && initialPosition) {
    scroll.scrollTop = initialPosition.scrollTop
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (pending.value || !loaded.size || !result.value) {
        return
      }
      const entry = entries.find((item) => item.isIntersecting)
      if (!entry) {
        return
      }
      const next = entry.target === topBoundary.value ? Math.min(...loaded) - 1 : Math.max(...loaded) + 1
      if (next > 0 && next <= result.value.pagination.totalPages && !loaded.has(next)) {
        router.replace({ query: { ...route.query, page: next } })
      }
    },
    { root: scrollContainer(), rootMargin: '40px' }
  )
  if (topBoundary.value) {
    observer.observe(topBoundary.value)
  }
  if (bottomBoundary.value) {
    observer.observe(bottomBoundary.value)
  }
})
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  controller?.abort()
  observer?.disconnect()
})

async function goToPage(value: number) {
  await router.replace({ query: { ...route.query, page: value, scroll: undefined } })
  scrollContainer()?.scrollTo({ top: 0, behavior: 'smooth' })
}
async function copyOrderLink(order: Order) {
  busyId.value = `${order.id}:link`
  try {
    await copy((await api.orderLink(order.id)).url)
    toast.add({ title: t('products.orderLinkCopied'), color: 'success' })
  } catch {
    toast.add({ title: t('products.orderLinkFailed'), color: 'error' })
  } finally {
    busyId.value = ''
  }
}
async function openOrder(order: Order) {
  if (busyId.value) {
    return
  }
  busyId.value = `${order.id}:open`
  try {
    await router.push({
      path: `/admin/products/orders/${encodeURIComponent(order.id)}`,
      query: { ordersReturnTo: route.fullPath }
    })
  } catch {
    toast.add({ title: t('products.orderLinkFailed'), color: 'error' })
  } finally {
    busyId.value = ''
  }
}
async function action(order: Order, name: 'retry' | 'fulfill') {
  busyId.value = `${order.id}:${name}`
  error.value = ''
  try {
    await api.orderAction(order.id, name)
    await load(true)
  } catch (cause) {
    const failure = cause as {
      data?: { message?: string; statusMessage?: string; data?: { message?: string } }
      message?: string
    }
    await load(true)
    const message =
      failure.data?.data?.message ||
      failure.data?.message ||
      failure.data?.statusMessage ||
      failure.message ||
      t('products.actionFailed')
    toast.add({ title: t('products.processingFailed'), description: message, color: 'error' })
  } finally {
    busyId.value = ''
  }
}
</script>

<template>
  <ProductsShell
    :title="t('products.orders')"
    :subtitle="t('products.ordersIntro')"
    icon="i-lucide-receipt-text"
    constrained
  >
    <template #actions>
      <UButton
        icon="i-lucide-refresh-cw"
        variant="ghost"
        color="neutral"
        size="sm"
        :loading="pending"
        :aria-label="t('common.refresh')"
        @click="load(true)"
      />
    </template>
    <template #controls>
      <div class="space-y-4">
        <UAlert v-if="error" color="error" variant="subtle" :title="error" />
        <PortalListToolbar
          v-model:search="searchInput"
          :search-placeholder="t('products.ordersSearch')"
          :filters="[
            {
              key: 'status',
              placeholder: t('products.status'),
              items: [
                { value: 'all', label: t('products.allStatuses') },
                ...['pending', 'accepted', 'paid', 'failed', 'expired'].map((value) => ({
                  value,
                  label: value === 'accepted' ? t('products.storeOverview.invoice') : t(`products.${value}`)
                }))
              ]
            },
            {
              key: 'mode',
              placeholder: t('products.storeMode'),
              items: [
                { value: 'all', label: t('products.allEnvironments') },
                { value: 'sandbox', label: t('products.sandboxMode') },
                { value: 'live', label: t('products.liveMode') }
              ]
            }
          ]"
          :filter-values="{ status, mode }"
          :sort-options="[
            { value: 'createdAt', label: t('products.orderSortCreated') },
            { value: 'total', label: t('products.orderSortTotal') },
            { value: 'email', label: t('products.orderSortCustomer') },
            { value: 'bookingReference', label: t('products.bookingReference') }
          ]"
          :sort-by="sortBy"
          :sort-dir="sortDir"
          @filter="toolbarFilter"
          @sort="updateQuery('sortBy', $event === 'createdAt' ? '' : $event)"
          @toggle-direction="updateQuery('sortDir', sortDir === 'asc' ? '' : 'asc')"
        />
      </div>
    </template>
    <div v-if="!items.length && !pending && !error" class="py-10 text-center">
      <UIcon name="i-lucide-receipt-text" class="mx-auto size-10 text-muted" />
      <h2 class="mt-3 font-semibold">{{ t(filtered ? 'products.noMatchingOrders' : 'products.noOrders') }}</h2>
      <p v-if="filtered" class="mt-1 text-sm text-muted">{{ t('products.noMatchingOrdersHelp') }}</p>
      <UButton v-if="filtered" class="mt-4" variant="outline" @click="clearFilters">{{
        t('products.clearOrderFilters')
      }}</UButton>
    </div>
    <div ref="listRoot">
      <div ref="topBoundary" class="h-px" aria-hidden="true" />
      <div class="grid gap-3">
        <UCard
          v-for="order in items"
          :key="order.id"
          role="link"
          tabindex="0"
          class="cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
          :aria-label="t('products.openOrder', { reference: order.booking_reference })"
          :aria-busy="busyId === `${order.id}:open`"
          @click="openOrder(order)"
          @keydown.enter.prevent="openOrder(order)"
          @keydown.space.prevent="openOrder(order)"
        >
          <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div class="flex min-w-0 items-start gap-3">
              <UAvatar icon="i-lucide-calendar-check" class="shrink-0" />
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-semibold">{{ productNames(order) }}</h2>
                  <ProductsTestOrderBadge v-if="order.snapshot.storeMode === 'sandbox'" />
                  <UBadge :color="statusColor(order.status)" variant="subtle">{{
                    order.paymentStatus ? t(`products.payment${order.paymentStatus}`) : t(`products.${order.status}`)
                  }}</UBadge>
                </div>
                <p class="mt-1 font-mono text-xs text-muted">{{ order.booking_reference }}</p>
                <p class="mt-2 truncate text-sm">{{ order.email }}</p>
                <p class="mt-1 text-xs text-muted">{{ new Date(order.created_at).toLocaleString(locale) }}</p>
              </div>
            </div>
            <strong class="shrink-0 font-medium">{{ amount(order) }}</strong>
          </div>
          <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-default pt-3" @click.stop @keydown.stop>
            <p
              v-if="order.lines.some((line) => requiresFulfillment(line.snapshot.product))"
              class="mr-auto text-sm text-muted"
            >
              {{
                t(
                  order.lines
                    .filter((line) => requiresFulfillment(line.snapshot.product))
                    .every((line) => line.fulfilled)
                    ? 'products.fulfilled'
                    : 'products.awaitingFulfillment'
                )
              }}
            </p>
            <UButton
              icon="i-lucide-link"
              variant="outline"
              size="xs"
              :loading="busyId === `${order.id}:link`"
              @click.stop="copyOrderLink(order)"
            >
              {{ t('products.copyClientOrderLink') }}
            </UButton>
            <UButton
              :to="
                order.invoice_id
                  ? {
                      path: `/admin/invoices/${encodeURIComponent(order.invoice_id)}`,
                      query: { ordersReturnTo: route.fullPath }
                    }
                  : undefined
              "
              :disabled="!order.invoice_id"
              icon="i-lucide-file-text"
              variant="outline"
              size="xs"
              >{{ t('products.invoice') }}</UButton
            >
            <UButton
              v-if="
                order.status === 'pending' ||
                (['paid', 'accepted'].includes(order.status) &&
                  (!order.notified ||
                    order.processing !== 'complete' ||
                    (order.snapshot.storeMode === 'sandbox' &&
                      (!order.client_id || ((order.total || 0) !== 0 && !order.invoice_id)))))
              "
              variant="outline"
              size="xs"
              :loading="busyId === `${order.id}:retry`"
              @click.stop="action(order, 'retry')"
              >{{ t('products.retry') }}</UButton
            >
            <UButton
              v-if="order.lines.some((line) => canFulfillOrderLine(order, line))"
              size="xs"
              :loading="busyId === `${order.id}:fulfill`"
              @click.stop="action(order, 'fulfill')"
              >{{ t('products.markFulfilled') }}</UButton
            >
          </div>
          <UAlert
            v-if="order.error"
            class="mt-3"
            color="error"
            variant="subtle"
            :title="t('products.processingFailed')"
            :description="order.error"
          />
        </UCard>
      </div>
      <div ref="bottomBoundary" class="h-px" aria-hidden="true" />
    </div>
    <p v-if="pending" role="status" class="text-sm text-muted">{{ t('products.loading') }}</p>
    <template v-if="result" #footer>
      <span>{{ t('products.results', result.pagination.totalItems) }}</span>
      <UPagination
        v-if="result.pagination.totalPages > 1"
        :page="page"
        :items-per-page="20"
        :total="result.pagination.totalItems"
        :disabled="pending"
        @update:page="goToPage"
      />
    </template>
  </ProductsShell>
</template>
