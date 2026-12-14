<script setup lang="ts">
import { checkoutFormListSchema, type CheckoutForm, type CheckoutFormInput } from '../../../../shared/checkout-forms'

const { t } = useI18n()
const api = useProducts()
const route = useRoute()
const router = useRouter()
const routeQuerySchema = checkoutFormListSchema.catch({
  search: '',
  status: 'active',
  sortBy: 'name',
  sortDir: 'asc',
  page: 1
})
const query = computed(() => routeQuerySchema.parse(route.query))
const search = ref(query.value.search)
const filters = computed(() => ({
  search: query.value.search,
  status: query.value.status,
  sortBy: query.value.sortBy,
  sortDir: query.value.sortDir
}))
const { items, pagination, pending, error, hasNextPage, hasPreviousPage, loadPage, loadNextPage, loadPreviousPage } =
  usePaginatedResource<CheckoutForm, typeof filters.value>({
    getKey: (form) => form.id,
    async fetchPage({ filters, page, signal }) {
      const response = await api.checkoutForms({ ...filters, page }, signal)
      return {
        items: response.items,
        pagination: {
          page,
          pageSize: 20,
          total: response.pagination.totalItems,
          pageCount: response.pagination.totalPages
        }
      }
    }
  })
type FormCard = (typeof items.value)[number]
const editing = ref<{ id?: string; form: CheckoutFormInput; key: number }>()
const busy = ref(false)
const failure = ref('')
let key = 0
const reload = () => loadPage(filters.value, { page: query.value.page })
watch(
  () => route.fullPath,
  () => {
    if (route.path === '/admin/products/checkout-forms') {
      search.value = query.value.search
      void reload()
    }
  }
)
const [{ data: options }] = await Promise.all([
  useAsyncData('product-checkout-form-options', api.checkoutFormOptions),
  reload()
])
const setFilter = (name: string, value?: string) =>
  router.replace({ query: { ...route.query, [name]: value || undefined, page: undefined } })
watchDebounced(
  search,
  (value) => {
    if (value.trim() !== query.value.search) {
      void setFilter('search', value.trim())
    }
  },
  { debounce: 250 }
)
watch(items, () => {
  if (editing.value?.id && !items.value.some((item) => item.id === editing.value?.id)) {
    editing.value = undefined
  }
})
const scrollContainer = ref<HTMLElement | null>(null)
const previous = ref<HTMLElement | null>(null)
const next = ref<HTMLElement | null>(null)
useAutoPagination({
  sentinel: previous,
  scrollContainer,
  canLoadMore: hasPreviousPage,
  loading: pending,
  async loadMore() {
    const height = scrollContainer.value?.scrollHeight ?? 0
    await loadPreviousPage()
    await nextTick()
    if (scrollContainer.value) {
      scrollContainer.value.scrollTop += scrollContainer.value.scrollHeight - height
    }
  },
  rootMargin: '240px 0px 0px'
})
useAutoPagination({
  sentinel: next,
  scrollContainer,
  canLoadMore: hasNextPage,
  loading: pending,
  loadMore: () => loadNextPage()
})
function open(form?: FormCard, duplicate = false) {
  failure.value = ''
  if (form && !duplicate && editing.value?.id === form.id) {
    editing.value = undefined
    return
  }
  editing.value = {
    id: duplicate ? undefined : form?.id,
    key: ++key,
    form: form
      ? {
          name: duplicate ? t('products.checkoutForms.copyName', { name: form.name.slice(0, 100) }) : form.name,
          questions: JSON.parse(JSON.stringify(form.questions))
        }
      : { name: '', questions: [] }
  }
}
async function save(form: CheckoutFormInput) {
  busy.value = true
  failure.value = ''
  try {
    await api.saveCheckoutForm(form, editing.value?.id)
    editing.value = undefined
    await reload()
  } catch (error) {
    const cause = error as { data?: { data?: { code?: string } } }
    failure.value = t(
      cause.data?.data?.code === 'WORKFLOW_TRIGGER_IN_USE'
        ? 'products.checkoutForms.triggerInUse'
        : 'products.checkoutForms.saveFailed'
    )
  } finally {
    busy.value = false
  }
}
async function archive(form: FormCard) {
  busy.value = true
  failure.value = ''
  try {
    await api.archiveCheckoutForm(form.id, !form.archived)
    editing.value = undefined
    await reload()
  } catch (cause) {
    failure.value = t(
      (cause as { statusCode?: number }).statusCode === 409
        ? 'products.checkoutForms.inUse'
        : 'products.checkoutForms.saveFailed'
    )
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ProductsShell
    :title="t('products.checkoutForms.title')"
    :subtitle="t('products.checkoutForms.intro')"
    icon="i-lucide-list-checks"
    constrained
  >
    <template #actions>
      <UButton v-if="items.length && !editing" icon="i-lucide-plus" color="neutral" variant="outline" @click="open()">
        {{ t('products.checkoutForms.new') }}
      </UButton>
    </template>
    <template #controls>
      <PortalListToolbar
        v-model:search="search"
        :filters="[
          {
            key: 'status',
            placeholder: t('products.checkoutForms.status'),
            items: ['active', 'archived', 'all'].map((value) => ({
              value,
              label: t(`products.checkoutForms.${value}`)
            }))
          }
        ]"
        :filter-values="{ status: query.status }"
        :sort-options="[
          { label: t('products.checkoutForms.name'), value: 'name' },
          { label: t('products.checkoutForms.updated'), value: 'updatedAt' }
        ]"
        :sort-by="query.sortBy"
        :sort-dir="query.sortDir"
        @filter="setFilter"
        @sort="setFilter('sortBy', $event)"
        @toggle-direction="setFilter('sortDir', query.sortDir === 'asc' ? 'desc' : 'asc')"
      />
      <UAlert v-if="failure || error" class="mt-3" color="error" :title="failure || t('products.loadFailed')" />
    </template>
    <div ref="scrollContainer" class="h-full min-h-0 space-y-3 overflow-y-auto">
      <div v-if="hasPreviousPage" ref="previous" class="h-px" aria-hidden="true" />
      <ProductsCheckoutFormEditor
        v-if="editing && !editing.id"
        :key="editing.key"
        :initial="editing.form"
        :editing="false"
        :marketing="options?.marketing ?? null"
        :languages="options?.languages ?? ['en', 'nl']"
        :default-locale="options?.defaultLocale ?? 'en'"
        :busy="busy"
        @save="save"
        @cancel="editing = undefined"
      />
      <UEmpty
        v-if="!items.length && !pending && !editing"
        icon="i-lucide-list-checks"
        variant="outline"
        :title="t('products.checkoutForms.empty')"
      >
        <template #actions>
          <UButton icon="i-lucide-plus" @click="open()">{{ t('products.checkoutForms.new') }}</UButton>
        </template>
      </UEmpty>
      <template v-for="form in items" :key="form.id">
        <UCard
          role="button"
          tabindex="0"
          :aria-expanded="editing?.id === form.id"
          class="cursor-pointer"
          @click="open(form)"
          @keydown.enter.self.prevent="open(form)"
          @keydown.space.self.prevent="open(form)"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <h2 class="font-semibold">{{ form.name }}</h2>
              <p class="text-sm text-muted">{{ t('products.checkoutForms.questionCount', form.questions.length) }}</p>
            </div>
            <div class="flex items-center gap-2" @click.stop @keydown.stop>
              <UBadge v-if="form.archived" color="neutral">{{ t('products.checkoutForms.archived') }}</UBadge>
              <UButton
                variant="ghost"
                color="neutral"
                icon="i-lucide-copy"
                :aria-label="t('products.checkoutForms.duplicate')"
                @click="open(form, true)"
              />
              <UButton
                variant="ghost"
                color="neutral"
                :disabled="busy"
                :icon="form.archived ? 'i-lucide-archive-restore' : 'i-lucide-archive'"
                :aria-label="t(form.archived ? 'products.checkoutForms.restore' : 'products.checkoutForms.archive')"
                @click="archive(form)"
              />
            </div>
          </div>
        </UCard>
        <ProductsCheckoutFormEditor
          v-if="editing?.id === form.id"
          :key="editing.key"
          :initial="editing.form"
          editing
          :marketing="options?.marketing ?? null"
          :languages="options?.languages ?? ['en', 'nl']"
          :default-locale="options?.defaultLocale ?? 'en'"
          :busy="busy"
          @save="save"
          @cancel="editing = undefined"
        />
      </template>
      <div v-if="hasNextPage" ref="next" class="h-px" aria-hidden="true" />
      <USkeleton v-if="pending" class="h-16" />
    </div>
    <template #footer>
      <span>{{ t('products.checkoutForms.records', pagination.total) }}</span>
      <UPagination
        v-if="pagination.pageCount > 1"
        :page="query.page"
        :total="pagination.total"
        :items-per-page="20"
        @update:page="router.replace({ query: { ...route.query, page: $event } })"
      />
    </template>
  </ProductsShell>
</template>
