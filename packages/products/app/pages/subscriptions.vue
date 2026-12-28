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
await refresh()
</script>

<template>
  <ProductsShell icon="i-lucide-repeat" :title="t('products.subscriptions')">
    <template #actions
      ><UButton
        icon="i-lucide-refresh-cw"
        variant="outline"
        :aria-label="t('common.refresh')"
        :disabled="busy"
        @click="refresh"
    /></template>
    <div class="space-y-5 wrap-anywhere">
      <UAlert v-if="!allowed" color="warning" :title="t('products.sub_restricted')" />
      <UAlert v-if="error" color="error" :title="error" />
      <UAlert v-else-if="saved" color="success" :title="t('products.saved')" />
      <UAlert
        v-else-if="route.query.payment"
        color="info"
        :title="t(route.query.payment === 'cancelled' ? 'products.sub_abandoned' : 'products.sub_return')"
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
            <UButton v-if="s.canPay" variant="outline" :disabled="busy" @click="execute(s)">{{
              t('products.sub_method')
            }}</UButton>
            <UButton
              v-if="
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
        <h2 class="text-xl font-semibold">{{ t('products.sub_compare') }}</h2>
        <p v-if="!account.plans.length">{{ t('products.sub_empty') }}</p>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
