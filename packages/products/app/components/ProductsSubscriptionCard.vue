<script setup lang="ts">
import type { Status } from '../../shared/agreement'
import { formatMoney } from '../../shared/money'
import { changePlans, nextCharge, type AccountPlan } from '../../shared/subscription-account'
import type { useSubscriptionReview } from '../composables/useSubscriptionReview'

const props = defineProps<{ subscription: AccountPlan; flow: ReturnType<typeof useSubscriptionReview> }>()
const { busy, date, execute, price, review } = props.flow
const { t, locale } = useI18n()
const data = computed(() => props.subscription.data)
const terms = computed(() => data.value.terms)
const charge = computed(() => nextCharge(data.value))
const chargeDate = computed(() => charge.value && (data.value.scheduled?.at || data.value.end))
const statusColors = {
  active: 'success',
  free: 'success',
  trialing: 'info',
  pending: 'warning',
  past_due: 'warning',
  suspended: 'error',
  expired: 'neutral',
  cancelled: 'neutral'
} as const satisfies Record<Status, string>
const paymentDue = computed(
  () => props.subscription.awaitingPayment || ['past_due', 'suspended'].includes(data.value.status)
)
const canChange = computed(() => changePlans(props.subscription, props.flow.account.value?.plans ?? []).length > 0)
const assigned = computed(() => data.value.status === 'pending' && !props.subscription.awaitingPayment)
const canCancel = computed(() => {
  const { status, upgrade, scheduled } = data.value
  return (
    !props.subscription.awaitingPayment &&
    !['expired', 'pending', 'cancelled'].includes(status) &&
    !upgrade &&
    (!scheduled || (scheduled.terms && scheduled.terms.interval !== 'free'))
  )
})
function shortDate(value: string) {
  return new Date(value).toLocaleDateString(locale.value, { dateStyle: 'medium' })
}
</script>

<template>
  <article class="portal-surface @container rounded-xl bg-default shadow-sm ring-1 ring-default/60">
    <div class="space-y-5 p-5 @xl:p-6">
      <header class="flex flex-col gap-4 @xl:flex-row @xl:justify-between">
        <div class="flex min-w-0 items-start gap-3">
          <div class="hidden size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary @xl:grid">
            <UIcon name="i-lucide-layers" class="size-6" />
          </div>
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 class="text-xl font-semibold text-highlighted">{{ terms.title }}</h2>
              <UBadge variant="subtle" :color="statusColors[data.status]" class="rounded-full">
                <span class="size-1.5 rounded-full bg-current" /><span class="text-highlighted">{{
                  t(`products.sub_${data.status}`)
                }}</span>
              </UBadge>
            </div>
            <div
              v-if="data.end || data.scheduled || data.upgrade || data.graceEnd"
              class="space-y-1 text-sm text-muted"
            >
              <p v-if="data.end && data.end !== chargeDate && data.status !== 'past_due'">
                {{ t('products.sub_end') }}
                <time :datetime="data.end" :title="date(data.end)" class="font-medium text-default">{{
                  shortDate(data.end)
                }}</time>
              </p>
              <p v-if="charge && chargeDate" class="flex flex-wrap items-center gap-x-1.5">
                <UIcon name="i-lucide-calendar-days" class="size-4" />
                {{ t('products.sub_nextCharge') }}
                <time :datetime="chargeDate" :title="date(chargeDate)" class="font-medium text-default">{{
                  shortDate(chargeDate)
                }}</time>
                <span v-if="data.scheduled">{{ price(charge) }} · {{ t(`products.${charge.taxBehavior}`) }}</span>
              </p>
              <p v-if="data.status === 'trialing' && data.end">
                {{
                  t('products.sub_remaining', {
                    days: Math.max(0, Math.ceil((Date.parse(data.end) - Date.now()) / 86400000))
                  })
                }}
              </p>
              <p v-if="data.scheduled">
                {{ t('products.sub_schedule') }} · {{ date(data.scheduled.at) }} ·
                {{ data.scheduled.terms?.title || t('products.sub_cancel') }}
              </p>
              <p v-else-if="data.upgrade">{{ t('products.sub_pending') }} · {{ data.upgrade.title }}</p>
              <p v-if="data.graceEnd && data.status !== 'past_due'">
                {{ t('products.sub_graceEnds') }} · {{ date(data.graceEnd) }}
              </p>
            </div>
          </div>
        </div>
        <div v-if="terms.interval !== 'free'" class="shrink-0 text-sm text-muted @xl:text-right">
          <p>
            <strong class="text-2xl font-semibold tracking-tight text-highlighted tabular-nums">{{
              formatMoney(terms.amount, terms.currency, locale)
            }}</strong>
            / {{ t(`products.${terms.interval}`).toLocaleLowerCase(locale) }}
          </p>
          <p class="text-xs">{{ t(`products.${terms.taxBehavior}`) }}</p>
        </div>
      </header>
      <UAlert
        v-if="data.status === 'past_due' && data.graceEnd"
        color="warning"
        variant="subtle"
        icon="i-lucide-credit-card"
        :title="t('products.paymentDueBy', { date: date(data.graceEnd) })"
      >
        <template #description>
          <p v-if="subscription.nextAttempt">
            {{ t('products.paymentRetryOn', { date: date(subscription.nextAttempt) }) }}
          </p>
          <p>{{ t(terms.fallback ? 'products.paymentFallback' : 'products.paymentSuspension') }}</p>
        </template>
      </UAlert>
      <UAlert v-if="subscription.failed" color="warning" :title="t('products.sub_failed')" />
      <div v-if="subscription.benefits.length" class="border-t border-default pt-4">
        <p class="mb-3 text-sm font-semibold text-highlighted">{{ t('products.includedRights') }}</p>
        <ul class="grid gap-x-6 gap-y-2.5 text-sm @2xl:grid-cols-2">
          <li v-for="(benefit, index) in subscription.benefits" :key="index" class="flex items-start gap-2">
            <UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" />
            {{ benefit }}
          </li>
        </ul>
      </div>
      <ProductsSubscriptionUsage :metrics="subscription.usage" />
    </div>
    <ProductsSubscriptionInvoices :items="subscription.invoices" embedded />
    <footer
      v-if="canChange || assigned || subscription.canPay || canCancel"
      class="flex flex-col gap-2 border-t border-default p-4 @lg:flex-row @lg:flex-wrap @lg:items-center @xl:px-6"
    >
      <UButton
        v-if="canChange"
        :to="{ path: '/subscriptions/plans', query: { family: subscription.family } }"
        icon="i-lucide-arrow-left-right"
        class="justify-center"
        :disabled="busy"
      >
        {{ t('products.sub_change') }}
      </UButton>
      <UButton v-if="assigned" class="justify-center" :disabled="busy" @click="review(terms)">
        {{ t('products.sub_review') }}
      </UButton>
      <UButton
        v-if="subscription.canPay"
        icon="i-lucide-credit-card"
        class="justify-center"
        :variant="paymentDue ? 'solid' : 'outline'"
        :disabled="busy"
        @click="execute(subscription)"
      >
        {{
          t(
            subscription.awaitingPayment
              ? 'products.resumePayment'
              : paymentDue
                ? 'products.retryPayment'
                : 'products.sub_method'
          )
        }}
      </UButton>
      <UButton
        v-if="subscription.canPay && subscription.awaitingPayment"
        class="justify-center @lg:ms-auto"
        color="neutral"
        variant="ghost"
        :disabled="busy"
        @click="execute(subscription, true)"
      >
        {{ t('products.discardPayment') }}
      </UButton>
      <UButton
        v-if="canCancel"
        class="justify-center @lg:ms-auto"
        color="neutral"
        variant="ghost"
        :disabled="busy"
        @click="review(terms, true)"
      >
        {{ t('products.sub_cancel') }}
      </UButton>
    </footer>
  </article>
</template>
