<script setup lang="ts">
definePageMeta({ key: (route) => route.fullPath, preserveOnOrganizationSwitch: true })
const { t } = useI18n()
const route = useRoute()
const flow = useSubscriptionReview()
const { account, allowed, busy, confirmation, error, refresh, reset, saved, selected, newPlans } = flow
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

watch([account, manualCheck], ([snapshot, request], [, lastRequest], onCleanup) => {
  checking.value = false
  checkFailed.value = false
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
  <ProductsShell
    icon="i-lucide-repeat"
    :stack-actions="account?.mode === 'sandbox'"
    :title="t('products.subscriptions')"
  >
    <template #actions>
      <UBadge v-if="account?.mode === 'sandbox'" class="mr-2 text-highlighted" color="warning" variant="subtle"
        >Sandbox</UBadge
      >
      <UButton
        icon="i-lucide-refresh-cw"
        variant="ghost"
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
        <ProductsSubscriptionCard v-for="s in account.subscriptions" :key="s.family" :subscription="s" :flow="flow" />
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
          v-if="newPlans.length"
          to="/subscriptions/plans"
          icon="i-lucide-plus"
          :variant="account.subscriptions.length ? 'outline' : 'solid'"
        >
          {{ t('products.sub_choose') }}
        </UButton>
      </template>
    </div>
  </ProductsShell>
</template>
