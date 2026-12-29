<script setup lang="ts">
import { z } from 'zod'
import { formatMoney } from '../../shared/money'
import {
  renewalStatuses,
  renewalFilters,
  type RenewalPage,
  type RenewalStatus
} from '../../shared/subscription-renewals'

const props = defineProps<{ subscription?: string }>()
const { locale, t } = useI18n()
const api = useSubscriptions()
const initial = () => ({ customer: '', product: '', status: 'all' as RenewalStatus | 'all', from: '', through: '' })
const state = reactive(initial())
const applied = ref(initial())
const schema = computed(() =>
  z
    .object({
      customer: renewalFilters.shape.customer,
      product: renewalFilters.shape.product,
      status: renewalFilters.shape.status,
      from: z.iso.date().or(z.literal('')),
      through: z.iso.date().or(z.literal(''))
    })
    .refine((f) => !f.from || !f.through || f.from <= f.through, {
      path: ['through'],
      message: t('products.renewals.range')
    })
)
const statuses = computed(() => [
  { label: t('products.allStatuses'), value: 'all' },
  ...renewalStatuses.map((value) => ({ value, label: t(`products.renewals.status.${value}`) }))
])
const tone = {
  paid: 'success',
  scheduled: 'info',
  processing: 'primary',
  past_due: 'warning',
  suspended: 'error',
  cancelled: 'neutral',
  free: 'neutral',
  refunded: 'neutral',
  partial: 'warning'
} as const
const result = shallowRef<RenewalPage>()
const page = ref(1)
const pending = ref(false)
const failed = ref(false)
const open = ref<string[]>([])
const root = ref<HTMLElement>()
const form = ref<{ clear: () => void }>()
let controller: AbortController | undefined
async function load(number = 1) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  pending.value = true
  failed.value = false
  try {
    const f = applied.value
    const response = await api.renewals(
      {
        ...f,
        from: f.from || undefined,
        through: f.through || undefined,
        subscription: props.subscription,
        page: number
      },
      request.signal
    )
    if (!request.signal.aborted) {
      result.value = response
      open.value = []
      if (number !== page.value) {
        root.value?.scrollIntoView({ block: 'start' })
      }
      page.value = number
    }
  } catch {
    if (!request.signal.aborted) {
      failed.value = true
    }
  } finally {
    if (!request.signal.aborted) {
      pending.value = false
    }
  }
}
function apply() {
  applied.value = { ...state }
  void load()
}
function reset() {
  form.value?.clear()
  Object.assign(state, initial())
  apply()
}
function toggle(key: string) {
  open.value = open.value.includes(key) ? open.value.filter((v) => v !== key) : [...open.value, key]
}
function date(value: string, withTime = false) {
  return new Date(value).toLocaleString(locale.value, {
    dateStyle: 'medium',
    timeStyle: withTime ? 'short' : undefined,
    timeZone: 'UTC'
  })
}
onBeforeUnmount(() => controller?.abort())
await load()
</script>

<template>
  <div ref="root" class="@container text-sm" :aria-busy="pending">
    <UForm
      v-if="!subscription"
      ref="form"
      :state="state"
      :schema="schema"
      novalidate
      class="mb-4 grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-6"
      @submit="apply"
    >
      <UFormField name="customer" :label="t('products.renewals.customer')">
        <UInput v-model="state.customer" class="w-full" icon="i-lucide-search" :maxlength="200" />
      </UFormField>
      <UFormField name="product" :label="t('products.renewals.product')">
        <UInput v-model="state.product" class="w-full" icon="i-lucide-search" :maxlength="200" />
      </UFormField>
      <UFormField name="status" :label="t('products.status')" class="col-span-full @2xl:col-span-1">
        <USelect v-model="state.status" :items="statuses" class="w-full" />
      </UFormField>
      <UFormField name="from" :label="t('products.renewals.from')" class="min-w-0">
        <UInput v-model="state.from" type="date" class="w-full" />
      </UFormField>
      <UFormField name="through" :label="t('products.renewals.through')" class="min-w-0">
        <UInput v-model="state.through" type="date" class="w-full" />
      </UFormField>
      <div class="flex items-end gap-2 col-span-full @2xl:col-span-1">
        <UButton type="submit" class="grow justify-center" :loading="pending" icon="i-lucide-list-filter">{{
          t('products.renewals.apply')
        }}</UButton>
        <UButton
          type="button"
          variant="outline"
          color="neutral"
          icon="i-lucide-filter-x"
          :aria-label="t('products.renewals.reset')"
          :title="t('products.renewals.reset')"
          @click="reset"
        />
      </div>
    </UForm>
    <UAlert v-if="failed" color="error" :title="t('products.loadFailed')" />
    <p v-else-if="!result" role="status" class="p-5 text-muted">{{ t('products.loading') }}</p>
    <template v-else>
      <div
        class="overflow-hidden border-default bg-default"
        :class="subscription ? 'border-t' : 'rounded-xl border shadow-xs'"
      >
        <p v-if="!result.items.length" class="py-8 text-center text-muted">{{ t('products.renewals.empty') }}</p>
        <template v-else>
          <div
            class="hidden @3xl:grid items-center gap-3 bg-elevated/60 px-5 py-3 text-xs font-medium text-muted"
            :class="
              subscription ? 'grid-cols-[1fr_1.5fr_1fr_0.8fr_0.8fr_1rem]' : 'grid-cols-[1fr_1.8fr_1fr_0.8fr_0.8fr_1rem]'
            "
          >
            <span>{{ t('products.renewals.due') }}</span
            ><span>{{ t(subscription ? 'products.renewals.product' : 'products.renewals.account') }}</span>
            <span>{{ t('products.status') }}</span
            ><span>{{ t('products.invoice') }}</span>
            <span class="text-right">{{ t('products.renewals.amount') }}</span>
          </div>
          <ul class="divide-y divide-default">
            <li v-for="r in result.items" :key="r.subscription + r.due">
              <div
                class="relative grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1 px-5 py-4"
                :class="[
                  subscription
                    ? '@3xl:grid-cols-[1fr_1.5fr_1fr_0.8fr_0.8fr_1rem]'
                    : '@3xl:grid-cols-[1fr_1.8fr_1fr_0.8fr_0.8fr_1rem]',
                  open.includes(r.subscription + r.due) && 'bg-elevated/30'
                ]"
              >
                <time :datetime="r.due" class="font-medium tabular-nums text-highlighted">{{ date(r.due) }}</time>
                <div class="col-span-2 row-start-2 min-w-0 break-words @3xl:col-span-1 @3xl:row-start-auto">
                  <p v-if="!subscription" class="font-medium">{{ r.customer }}</p>
                  <span class="text-muted">{{ r.product }}</span>
                </div>
                <UBadge
                  class="w-fit rounded-full row-start-3 @3xl:row-start-auto"
                  variant="subtle"
                  :color="tone[r.status]"
                  >{{ t(`products.renewals.status.${r.status}`) }}</UBadge
                >
                <div class="row-start-3 text-right @3xl:row-start-auto @3xl:text-left">
                  <ULink
                    v-if="r.invoice"
                    class="relative z-10 font-medium text-primary hover:underline"
                    :to="'/admin/invoices/' + r.invoice.id"
                    >{{ r.invoice.number }}</ULink
                  >
                  <span v-else class="hidden @3xl:inline text-muted">—</span>
                </div>
                <strong
                  class="row-start-1 col-start-2 text-right tabular-nums text-highlighted @3xl:col-start-auto @3xl:row-start-auto"
                  >{{ formatMoney(r.amount, r.currency, locale) }}</strong
                >
                <button
                  type="button"
                  class="row-start-1 col-start-3 cursor-pointer text-muted after:absolute after:inset-0 hover:text-primary @3xl:col-start-auto @3xl:row-start-auto"
                  :aria-expanded="open.includes(r.subscription + r.due)"
                  :aria-label="t('products.renewals.details', { date: date(r.due), name: r.customer })"
                  @click="toggle(r.subscription + r.due)"
                >
                  <UIcon
                    name="i-lucide-chevron-down"
                    class="block size-4"
                    :class="{ 'rotate-180': open.includes(r.subscription + r.due) }"
                  />
                </button>
              </div>
              <div v-if="open.includes(r.subscription + r.due)" class="space-y-3 bg-elevated/30 px-5 pb-5">
                <div class="flex flex-wrap gap-x-8 gap-y-2 border-t border-default pt-3">
                  <div
                    v-for="(value, key) in {
                      due: r.due,
                      periodEnd: r.periodEnd,
                      next: r.nextAttempt,
                      deadline: r.deadline
                    }"
                    v-show="value"
                    :key="key"
                  >
                    <p class="text-xs text-muted">{{ t(`products.renewals.${key}`) }}</p>
                    <time v-if="value" :datetime="value">{{ date(value, true) }} UTC</time>
                  </div>
                </div>
                <p v-if="r.status === 'past_due' && !r.nextAttempt" class="text-muted">
                  {{ t('products.renewals.noRetry') }}
                </p>
                <ol v-if="r.activity.length" class="space-y-2">
                  <li
                    v-for="(event, index) in r.activity"
                    :key="index"
                    class="flex flex-wrap items-center gap-x-2 gap-y-1"
                  >
                    <UIcon
                      :name="
                        event.kind === 'paid'
                          ? 'i-lucide-circle-check'
                          : event.kind === 'failed'
                            ? 'i-lucide-circle-x'
                            : ['missing', 'abandoned'].includes(event.kind)
                              ? 'i-lucide-credit-card'
                              : 'i-lucide-mail'
                      "
                      class="size-4"
                      :class="
                        event.kind === 'failed' ? 'text-error' : event.kind === 'paid' ? 'text-success' : 'text-muted'
                      "
                    />
                    {{ t(`products.renewals.events.${event.kind}`) }}
                    <time class="text-xs text-muted" :datetime="event.at">{{ date(event.at, true) }} UTC</time>
                  </li>
                </ol>
              </div>
            </li>
          </ul>
        </template>
      </div>
      <div
        class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
        :class="subscription ? 'px-5 py-3' : 'py-3'"
      >
        <span>{{ t('products.renewals.hint') }}</span>
        <span>{{ t('products.results', result.total) }}</span>
        <UPagination
          v-if="result.total > result.pageSize"
          :page="page"
          :items-per-page="result.pageSize"
          :total="result.total"
          :disabled="pending"
          @update:page="load"
        />
      </div>
    </template>
  </div>
</template>
