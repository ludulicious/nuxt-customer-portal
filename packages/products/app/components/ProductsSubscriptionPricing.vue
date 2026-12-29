<script setup lang="ts">
import type { Terms } from '../../shared/agreement'
import type { AccountPlan } from '../../shared/subscription-account'
import { subscriptionBenefits } from '../../shared/subscription-benefits'
import { formatMoney } from '../../shared/money'
import type { useSubscriptionReview } from '../composables/useSubscriptionReview'

const props = defineProps<{ plans: Terms[]; current?: AccountPlan; flow: ReturnType<typeof useSubscriptionReview> }>()
const { t, locale } = useI18n()
const { busy, price, review, trial } = props.flow
const currencies = computed(() => [...new Set(props.plans.filter((p) => p.interval !== 'free').map((p) => p.currency))])
const currency = ref(props.current?.data.terms.currency ?? currencies.value[0])
const offers = computed(() => props.plans.filter((p) => p.interval === 'free' || p.currency === currency.value))
const intervals = computed(() =>
  (['month', 'year'] as const).filter((key) => offers.value.some((p) => p.interval === key))
)
const interval = ref(props.current?.data.terms.interval === 'year' ? 'year' : intervals.value[0])
watch(currency, () => {
  if (!interval.value || !intervals.value.includes(interval.value)) {
    interval.value = intervals.value[0]
  }
})
const cards = computed(() =>
  offers.value
    .filter((p) => p.interval === 'free' || p.interval === interval.value)
    .sort((a, b) => a.amount - b.amount)
    .map((plan) => {
      const active = plan.version === props.current?.data.terms.version
      return { plan, active, benefits: active ? props.current!.benefits : subscriptionBenefits(plan, locale.value) }
    })
)
const common = computed(() =>
  cards.value.length > 1
    ? cards.value[0]!.benefits.filter((label) => cards.value.every((card) => card.benefits.includes(label)))
    : []
)
const periodHint = computed(() => {
  const data = props.current?.data
  if (!data?.end) {
    return ''
  }
  const date = new Date(data.end).toLocaleDateString(locale.value, { dateStyle: 'medium' })
  return t(
    data.status === 'trialing' || interval.value !== data.terms.interval
      ? 'products.sub_atRenewal'
      : 'products.sub_changeTiming',
    { date }
  )
})
</script>

<template>
  <section class="@container space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div v-if="current" class="text-sm">
        <p class="mb-1 text-muted">{{ t('products.sub_current') }}</p>
        <p class="font-semibold text-highlighted">{{ current.data.terms.title }} · {{ price(current.data.terms) }}</p>
      </div>
      <USelect
        v-if="!current && currencies.length > 1"
        v-model="currency"
        :aria-label="t('products.currency')"
        :items="currencies"
      />
      <div
        v-if="intervals.length > 1"
        role="group"
        :aria-label="t('products.sub_frequency')"
        class="portal-surface flex rounded-lg bg-default p-1 ring-1 ring-default"
      >
        <UButton
          v-for="key in intervals"
          :key="key"
          :aria-pressed="interval === key"
          :color="interval === key ? 'primary' : 'neutral'"
          :variant="interval === key ? 'solid' : 'ghost'"
          class="justify-center px-4"
          @click="interval = key"
        >
          {{ t(key === 'month' ? 'products.sub_monthly' : 'products.sub_yearly') }}
        </UButton>
      </div>
    </div>
    <p v-if="periodHint" class="text-sm text-muted">{{ periodHint }}</p>
    <div class="plans grid gap-4">
      <article
        v-for="{ plan, active, benefits } in cards"
        :key="plan.version"
        :aria-current="active ? 'true' : undefined"
        class="portal-surface row-span-4 grid grid-rows-subgrid gap-y-0 rounded-xl bg-default p-5 shadow-sm ring-default/60"
        :class="active ? 'ring-2 ring-primary' : 'ring-1'"
      >
        <h2 class="text-lg leading-tight font-semibold text-highlighted">{{ plan.title }}</h2>
        <div class="mt-4 mb-5">
          <p v-if="plan.interval === 'free'" class="text-2xl font-semibold">{{ t('products.sub_free') }}</p>
          <template v-else>
            <p class="text-sm text-muted">
              <strong class="text-2xl font-semibold tracking-tight text-highlighted tabular-nums">{{
                formatMoney(plan.amount, plan.currency, locale)
              }}</strong>
              / {{ t(`products.${plan.interval}`).toLocaleLowerCase(locale) }}
            </p>
            <p class="mt-1 text-xs text-muted">{{ t(`products.${plan.taxBehavior}`) }}</p>
          </template>
        </div>
        <ul class="mb-5 space-y-2.5 border-t border-default pt-4 text-sm">
          <li v-for="label in benefits.filter((b) => !common.includes(b))" :key="label" class="flex items-start gap-2">
            <UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" />{{ label }}
          </li>
        </ul>
        <div class="mt-auto">
          <p v-if="!active && !flow.isChange(plan) && trial(plan)" class="mb-2 text-sm text-muted">
            {{ t('products.sub_trial', { days: trial(plan) }) }}
          </p>
          <div
            v-if="active"
            class="flex items-center justify-center gap-1.5 rounded-md bg-primary/10 px-2 py-1.5 text-sm font-medium text-primary"
          >
            <UIcon name="i-lucide-circle-check" class="size-4" />{{ t('products.sub_current') }}
          </div>
          <UButton
            v-else
            block
            variant="outline"
            :disabled="busy"
            :aria-label="t('products.sub_selectPlan', { plan: plan.title })"
            @click="review(plan)"
          >
            {{ t('products.sub_select') }}
          </UButton>
        </div>
      </article>
    </div>
    <div v-if="common.length" class="portal-surface rounded-xl bg-default p-5 ring-1 ring-default/60">
      <p class="mb-3 text-sm font-semibold text-highlighted">{{ t('products.sub_common') }}</p>
      <ul class="grid gap-x-6 gap-y-2 text-sm @2xl:grid-cols-2">
        <li v-for="label in common" :key="label" class="flex items-start gap-2">
          <UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" />{{ label }}
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.plans {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
}
</style>
