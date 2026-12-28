<script setup lang="ts">
import { nextCharge } from '../../shared/subscription-account'
import { subscriptionBenefits } from '../../shared/subscription-benefits'

definePageMeta({ key: (route) => route.fullPath, preserveOnOrganizationSwitch: true })
const { t, locale } = useI18n()
const route = useRoute()
const flow = useSubscriptionReview()
const {
  account,
  allowed,
  busy,
  confirmation,
  date,
  error,
  execute,
  isChange,
  price,
  refresh,
  reset,
  review,
  saved,
  selectable,
  selected,
  trial
} = flow
const charges = computed(() => (account.value?.subscriptions ?? []).map((s) => nextCharge(s.data)))
const comparing = ref(false)
const checking = ref(false)
const checkFailed = ref(false)
const returning = route.query.payment === 'return' || route.query.payment === 'pending'
const pending = computed(() => {
  const candidates = account.value?.subscriptions.filter((s) => s.awaitingPayment) ?? []
  return route.query.family
    ? candidates.find((s) => s.family === route.query.family)
    : candidates.length === 1
      ? candidates[0]
      : undefined
})

const manualCheck = ref(0)
function reload() {
  if (pending.value) {
    manualCheck.value++
  } else {
    void refresh()
  }
}

watch([account, manualCheck], ([snapshot, request], [previous, lastRequest], onCleanup) => {
  checking.value = false
  checkFailed.value = false
  if (snapshot?.organizationId !== previous?.organizationId) {
    comparing.value = false
  }
  const subscription = pending.value
  if (!snapshot || !subscription || (!returning && request === lastRequest)) {
    return
  }
  const body = { organizationId: snapshot.organizationId, family: subscription.family, revision: subscription.revision }
  const controller = new AbortController()
  let retry: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    controller.abort()
    clearTimeout(retry)
  })
  async function check(attempt: number) {
    checking.value = true
    try {
      const result = await $fetch<{ pending: boolean }, string>('/api/products/subscriptions/reconcile', {
        method: 'POST',
        body,
        signal: controller.signal
      })
      if (controller.signal.aborted) {
        return
      }
      if (!result.pending) {
        await refresh()
        return
      }
      if (attempt < 3) {
        retry = setTimeout(() => void check(attempt + 1), 3500)
        return
      }
    } catch {
      if (controller.signal.aborted) {
        return
      }
      checkFailed.value = true
    }
    checking.value = false
  }
  void check(1)
})
await refresh()
</script>

<template>
  <ProductsShell icon="i-lucide-repeat" :title="t('products.subscriptions')">
    <template #actions
      ><UButton
        icon="i-lucide-refresh-cw"
        variant="outline"
        :aria-label="t('common.refresh')"
        :disabled="busy || checking"
        @click="reload"
    /></template>
    <div class="space-y-5 wrap-anywhere">
      <UAlert v-if="!allowed" color="warning" :title="t('products.sub_restricted')" />
      <UAlert v-if="error" color="error" :title="error" />
      <UAlert v-else-if="saved" color="success" :title="t('products.saved')" />
      <UAlert v-else-if="route.query.payment === 'cancelled'" color="info" :title="t('products.sub_abandoned')" />
      <UAlert v-else-if="checkFailed" color="warning" :title="t('products.sub_checkFailed')" />
      <UAlert
        v-else-if="checking || (returning && pending)"
        color="info"
        :title="t(checking ? 'products.sub_checking' : 'products.sub_return')"
      />
      <template v-if="account">
        <UBadge v-if="account.mode === 'sandbox'" color="warning">Sandbox</UBadge>
        <UCard v-for="(s, index) in account.subscriptions" :key="s.family">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-semibold">{{ s.data.terms.title }}</h2>
            <UBadge>{{ t(`products.sub_${s.data.status}`) }}</UBadge>
          </div>
          <p>
            {{ price(s.data.terms) }}<span v-if="s.benefits.length"> · {{ s.benefits.join(' · ') }}</span>
          </p>
          <ProductsSubscriptionUsage :metrics="s.usage" />
          <p v-if="s.data.end">
            {{ t('products.sub_end') }} · {{ date(s.data.end) }}
            <span v-if="s.data.status === 'trialing'"
              >·
              {{
                t('products.sub_remaining', {
                  days: Math.max(0, Math.ceil((Date.parse(s.data.end) - Date.now()) / 86400000))
                })
              }}</span
            >
          </p>
          <p v-if="charges[index] && s.data.end">
            {{ t('products.sub_nextCharge') }} · {{ price(charges[index]!) }} ·
            {{ date(s.data.scheduled?.at || s.data.end) }} · {{ t(`products.${charges[index]!.taxBehavior}`) }}
          </p>
          <p v-if="s.data.scheduled">
            {{ t('products.sub_schedule') }} · {{ date(s.data.scheduled.at) }} ·
            {{ s.data.scheduled.terms?.title || t('products.sub_cancel') }}
          </p>
          <p v-else-if="s.data.upgrade">{{ t('products.sub_pending') }} · {{ s.data.upgrade.title }}</p>
          <p v-if="s.data.graceEnd">{{ t('products.sub_graceEnds') }} · {{ date(s.data.graceEnd) }}</p>
          <UAlert v-if="s.failed" color="warning" :title="t('products.sub_failed')" />
          <div class="mt-4 flex flex-wrap gap-2">
            <UButton v-if="s.invoiceId" variant="outline" :to="`/invoices/${s.invoiceId}`">{{
              t('products.viewInvoice')
            }}</UButton>
            <UButton v-if="s.canPay" variant="outline" :disabled="busy" @click="execute(s)">{{
              t(
                s.awaitingPayment
                  ? 'products.resumePayment'
                  : ['past_due', 'suspended'].includes(s.data.status)
                    ? 'products.retryPayment'
                    : 'products.sub_method'
              )
            }}</UButton>
            <UButton
              v-if="s.canPay && s.awaitingPayment"
              variant="outline"
              :disabled="busy"
              @click="execute(s, true)"
              >{{ t('products.discardPayment') }}</UButton
            >
            <UButton
              v-if="
                !s.awaitingPayment &&
                !['expired', 'pending', 'cancelled'].includes(s.data.status) &&
                !s.data.upgrade &&
                (!s.data.scheduled || (s.data.scheduled.terms && s.data.scheduled.terms.interval !== 'free'))
              "
              color="neutral"
              variant="outline"
              :disabled="busy"
              @click="review(s.data.terms, true)"
              >{{ t('products.sub_cancel') }}</UButton
            >
          </div></UCard
        >
        <ProductsSubscriptionInvoices :key="account.organizationId" />
        <div
          v-if="selected"
          ref="confirmation"
          tabindex="-1"
          class="scroll-mt-24 rounded-xl border border-primary p-5"
          @keydown.esc="reset"
        >
          <ProductsSubscriptionConfirmation :flow="flow" />
        </div>
        <p v-if="!account.subscriptions.length">{{ t('products.sub_empty') }}</p>
        <UButton
          v-if="account.plans.length"
          variant="outline"
          color="neutral"
          :aria-expanded="comparing"
          :trailing-icon="comparing ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          @click="comparing = !comparing"
          >{{ t('products.sub_compare') }}</UButton
        >
        <div v-if="comparing" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <UCard v-for="p in account.plans" :key="p.version">
            <p class="text-sm text-muted">{{ p.family }}</p>
            <h3 class="font-semibold">{{ p.title }}</h3>
            <p class="my-3 text-xl">{{ price(p) }}</p>
            <p v-if="p.interval !== 'free'" class="text-sm text-muted">{{ t(`products.${p.taxBehavior}`) }}</p>
            <ul class="my-3 list-disc pl-5">
              <li v-for="(benefit, index) in subscriptionBenefits(p, locale)" :key="index">{{ benefit }}</li>
            </ul>
            <p v-if="trial(p) && !isChange(p)">{{ t('products.sub_trial', { days: trial(p) }) }}</p>
            <UButton v-if="selectable(p)" class="mt-3" :disabled="busy" @click="review(p)">{{
              t('products.sub_review')
            }}</UButton>
          </UCard>
        </div>
      </template>
    </div>
  </ProductsShell>
</template>
