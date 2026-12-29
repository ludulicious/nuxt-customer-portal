<script setup lang="ts">
import { states } from '../../../../shared/agreement'
import type { AdminRow, AdminOverview } from '../../../../shared/subscription-admin'
import { formatMoney } from '../../../../shared/money'

const api = useSubscriptions(),
  route = useRoute(),
  router = useRouter()
const { locale, t } = useI18n()
const resource = api.list()
const activeTab = computed(() =>
  route.query.tab === 'overview' || route.query.tab === 'renewals' ? route.query.tab : 'subscriptions'
)
const expanded = ref<string[]>([])
function selectTab(tab: string | number) {
  clearTimeout(timer)
  void router.push({ query: tab === 'subscriptions' ? {} : { tab: String(tab) } })
}
function toggleRenewals(id: string) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter((v) => v !== id) : [...expanded.value, id]
}
const overview = shallowRef<AdminOverview>(),
  editing = ref(''),
  failed = ref(false)
const items = computed(() => resource.items.value as unknown as AdminRow[])
const query = computed(() => ({
  search: String(route.query.search || ''),
  sortBy: String(route.query.sortBy || 'updatedAt'),
  sortDir: route.query.sortDir === 'asc' ? ('asc' as const) : ('desc' as const),
  status: String(route.query.status || 'all')
}))
const search = ref(query.value.search)
const update = (key: string, value?: string) =>
  router.replace({ query: { ...route.query, [key]: value === 'all' || !value ? undefined : value, page: undefined } })
let timer: ReturnType<typeof setTimeout>
watch(search, (v) => {
  clearTimeout(timer)
  if (v !== query.value.search) {
    timer = setTimeout(() => update('search', v), 300)
  }
})
onUnmounted(() => clearTimeout(timer))
async function load() {
  editing.value = ''
  search.value = query.value.search
  await resource.loadPage(query.value, { page: Math.max(1, Number(route.query.page) || 1) })
}
async function refresh() {
  if (activeTab.value === 'renewals') {
    return
  }
  expanded.value = []
  failed.value = false
  try {
    overview.value = await api.overview(locale.value)
    if (activeTab.value === 'subscriptions') {
      await load()
    }
  } catch {
    failed.value = true
  }
}
const scrollContainer = ref<HTMLElement | null>(null),
  top = ref<HTMLElement | null>(null),
  bottom = ref<HTMLElement | null>(null)
let synced = ''
async function more(back: boolean) {
  const height = scrollContainer.value?.scrollHeight || 0
  const result = await (back ? resource.loadPreviousPage() : resource.loadNextPage())
  if (!result) {
    return
  }
  await nextTick()
  if (back && scrollContainer.value) {
    scrollContainer.value.scrollTop += scrollContainer.value.scrollHeight - height
  }
  const next = { query: { ...route.query, page: String(result.pagination.page) } }
  synced = router.resolve(next).fullPath
  await router.replace(next)
}
useAutoPagination({
  sentinel: top,
  scrollContainer,
  canLoadMore: () => resource.hasPreviousPage.value,
  loading: () => resource.pending.value,
  loadMore: () => more(true),
  rootMargin: '240px 0px 0px 0px'
})
useAutoPagination({
  sentinel: bottom,
  scrollContainer,
  canLoadMore: () => resource.hasNextPage.value,
  loading: () => resource.pending.value,
  loadMore: () => more(false)
})
watch(
  () => route.fullPath,
  (path) => {
    if (activeTab.value === 'renewals') {
      return
    }
    if (failed.value || !overview.value || activeTab.value === 'overview') {
      void refresh()
      return
    }
    if (path !== synced) {
      void load()
    }
    synced = ''
  }
)
const toggle = (id: string) => {
  editing.value = editing.value === id ? '' : id
}
await refresh()
</script>

<template>
  <ProductsShell
    constrained
    icon="i-lucide-repeat"
    :title="t('products.subscriptions')"
    :subtitle="t('products.sub_intro')"
  >
    <template v-if="activeTab === 'subscriptions'" #actions
      ><UButton icon="i-lucide-plus" variant="outline" @click="toggle('new')">{{
        t('products.sub_assign')
      }}</UButton></template
    >
    <template #controls>
      <UTabs
        :model-value="activeTab"
        :items="[
          { label: t('products.subscriptionOverview.title'), value: 'overview', icon: 'i-lucide-layout-dashboard' },
          { label: t('products.subscriptions'), value: 'subscriptions', icon: 'i-lucide-layers' },
          { label: t('products.renewals.title'), value: 'renewals', icon: 'i-lucide-calendar-sync' }
        ]"
        :content="false"
        variant="link"
        :ui="{ list: 'justify-start', trigger: 'grow-0 max-sm:px-2 max-sm:text-xs', leadingIcon: 'max-sm:hidden' }"
        @update:model-value="selectTab"
      />
    </template>
    <ProductsRenewals v-if="activeTab === 'renewals'" />
    <template v-else-if="activeTab === 'overview'">
      <UAlert v-if="failed" color="error" :title="t('products.loadFailed')">
        <template #actions
          ><UButton @click="refresh">{{ t('products.tryAgain') }}</UButton></template
        >
      </UAlert>
      <ProductsSubscriptionOverview v-else-if="overview" :metrics="overview.metrics" :mode="overview.mode" />
      <p v-else role="status">{{ t('products.loading') }}</p>
    </template>
    <div v-else ref="scrollContainer" class="h-full overflow-y-auto space-y-3">
      <UAlert v-if="failed || resource.error.value" color="error" :title="t('products.loadFailed')" />
      <template v-if="overview">
        <PortalListToolbar
          v-model:search="search"
          :search-placeholder="t('products.search')"
          :filters="[
            {
              key: 'status',
              placeholder: t('products.status'),
              items: [
                { value: 'all', label: t('products.allStatuses') },
                ...states.map((value) => ({ value, label: t(`products.sub_${value}`) }))
              ]
            }
          ]"
          :filter-values="{ status: query.status }"
          :sort-options="['updatedAt', 'title'].map((value) => ({ value, label: t(`products.${value}`) }))"
          :sort-by="query.sortBy"
          :sort-dir="query.sortDir"
          @filter="update"
          @sort="update('sortBy', $event)"
          @toggle-direction="update('sortDir', query.sortDir === 'asc' ? 'desc' : 'asc')"
        />
        <ProductsSubscriptionForm
          v-if="editing === 'new'"
          :overview="overview"
          @close="editing = ''"
          @saved="refresh"
        />
        <p v-if="!items.length && !resource.pending.value" class="p-8 text-center text-muted">
          {{ t('products.sub_empty') }}
        </p>
        <div v-if="resource.hasPreviousPage.value" ref="top" class="h-px" />
        <template v-for="item in items" :key="item.id">
          <UCard>
            <button
              class="flex w-full flex-wrap items-center justify-between gap-3 text-left"
              :aria-expanded="editing === item.id"
              @click="toggle(item.id)"
            >
              <div>
                <strong>{{ item.name }} · {{ item.data.terms.title }}</strong>
                <p class="text-sm text-muted">
                  {{ item.family }} · {{ formatMoney(item.data.terms.amount, item.data.terms.currency, locale) }} /
                  {{ t(`products.${item.data.terms.interval === 'free' ? 'sub_free' : item.data.terms.interval}`) }}
                </p>
              </div>
              <span v-if="item.data.end"
                >{{ t('products.sub_end') }} · {{ new Date(item.data.end).toLocaleDateString(locale) }}</span
              >
              <UBadge variant="subtle">{{ t(`products.sub_${item.data.status}`) }}</UBadge
              ><UIcon name="i-lucide-chevron-down" />
            </button>
            <p v-if="item.data.scheduled">
              {{ t('products.sub_schedule') }} · {{ new Date(item.data.scheduled.at).toLocaleString(locale) }} ·
              {{ item.data.scheduled.terms?.title || t('products.sub_cancel') }}
            </p>
            <p v-else-if="item.data.upgrade">{{ t('products.sub_pending') }} · {{ item.data.upgrade.title }}</p>
            <p v-if="item.data.graceEnd">
              {{ t('products.sub_graceEnds') }} · {{ new Date(item.data.graceEnd).toLocaleString(locale) }}
            </p>
            <UAlert v-if="item.failed" color="error" :title="t('products.sub_failed')" />
            <ProductsSubscriptionUsage :metrics="item.usage" />
            <div class="mt-4 mb-2 overflow-hidden rounded-xl ring-1 ring-default">
              <button
                type="button"
                class="flex w-full items-center gap-2.5 px-5 py-4 text-sm font-semibold text-highlighted hover:bg-elevated/50 sm:px-6"
                :aria-expanded="expanded.includes(item.id)"
                @click="toggleRenewals(item.id)"
              >
                <UIcon name="i-lucide-calendar-sync" class="size-5 text-primary" />
                {{ t('products.renewals.title') }}
                <UIcon
                  name="i-lucide-chevron-down"
                  class="ms-auto size-4 text-muted"
                  :class="{ 'rotate-180': expanded.includes(item.id) }"
                />
              </button>
              <ProductsRenewals v-if="expanded.includes(item.id)" :key="item.revision" :subscription="item.id" />
            </div>
            <ProductsSubscriptionInvoices :items="item.invoices" />
            <details class="mt-2 text-sm">
              <summary class="cursor-pointer">{{ t('products.sub_history') }}</summary>
              <div v-for="(e, i) in item.history" :key="i" class="mt-2 wrap-anywhere">
                {{ new Date(e.date).toLocaleString(locale) }} · {{ e.actor.original }} → {{ e.actor.effective }} ·
                {{ e.reason }} · {{ e.before }} → {{ e.after }}
                <p v-if="e.previous">
                  {{ e.previous.title }} · {{ formatMoney(e.previous.amount, e.previous.currency, locale) }} ·
                  {{ e.previous.rights.join(', ') }}
                </p>
                <p>
                  → {{ e.current.title }} · {{ formatMoney(e.current.amount, e.current.currency, locale) }} ·
                  {{ e.current.rights.join(', ') }}
                </p>
              </div>
            </details>
          </UCard>
          <ProductsSubscriptionForm
            v-if="editing === item.id"
            :row="item"
            :overview="overview"
            @close="editing = ''"
            @saved="refresh"
          />
        </template>
        <div v-if="resource.hasNextPage.value" ref="bottom" class="h-px" />
      </template>
    </div>
    <template v-if="activeTab === 'subscriptions'" #footer
      >{{ resource.pagination.value.total }} {{ t('products.subscriptions') }}</template
    >
  </ProductsShell>
</template>
