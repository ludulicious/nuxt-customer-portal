<script setup lang="ts">
import { changeIntervals, recoverySchedule, type FallbackPlan, type Plan } from '../../shared/subscriptions'
import { currencyScale } from '../../shared/money'

const plan = defineModel<Plan>({ required: true })
const props = defineProps<{ productId?: string; free: boolean; prices: { currency: string; amount: number }[] }>()
const { t } = useI18n()
const schedule = computed(() => recoverySchedule(plan.value))
const dayOptions = computed(() =>
  Array.from({ length: Math.min(60, plan.value.graceDays) - 1 }, (_, index) => ({
    value: index + 1,
    label: t('products.recoveryDay', { day: index + 1 })
  }))
)
watch(
  () => plan.value.graceDays,
  () => {
    for (const field of ['retryDays', 'paymentReminderDays'] as const) {
      if (plan.value[field]) {
        plan.value[field] = schedule.value[field]
      }
    }
  }
)
const api = useProducts()
const fallbacks = ref<FallbackPlan[]>([])
const loading = ref(true)
const failed = ref(false)
onMounted(async () => {
  try {
    fallbacks.value = await api.fallbacks()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})
const eligible = computed(() =>
  fallbacks.value.filter((p) => p.id !== props.productId && p.family === plan.value.family.trim())
)
const invalidFallback = computed(
  () =>
    !loading.value &&
    !failed.value &&
    !!plan.value.fallback &&
    !eligible.value.some((p) => p.slug === plan.value.fallback)
)
const fallbackItems = computed(() => [
  { label: t('products.noFallback'), value: '__none' },
  ...eligible.value.map((p) => ({
    label: p.title === p.slug ? p.title : p.title + ' (' + p.slug + ')',
    value: p.slug
  })),
  ...(plan.value.fallback && !eligible.value.some((p) => p.slug === plan.value.fallback)
    ? [{ label: plan.value.fallback, value: plan.value.fallback, disabled: true }]
    : [])
])
const rights = ref(plan.value.rights.join(', '))
watch(rights, (v) => {
  plan.value.rights = v
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
})
</script>

<template>
  <div class="space-y-4">
    <UFormField name="subscription.family" :label="t('products.planFamily')" required
      ><UInput v-model="plan.family" placeholder="maintenance" class="w-full"
    /></UFormField>
    <UFormField name="subscription.rights" :label="t('products.planRights')"
      ><UTextarea v-model="rights" class="w-full"
    /></UFormField>
    <USwitch v-model="plan.changes" :label="t('products.changes')" />
    <template v-if="!free">
      <UFormField name="subscription.intervals" :help="t('products.intervalHelp')" :label="t('products.intervals')"
        ><USelect
          :model-value="plan.intervals"
          class="w-full"
          :items="(['month', 'year', 'both'] as const).map((value) => ({ value, label: t(`products.${value}`) }))"
          @update:model-value="changeIntervals(plan, prices, $event)"
      /></UFormField>
      <UFormField name="subscription.annual">
        <div v-for="(price, i) in prices" :key="price.currency + plan.intervals" class="grid gap-3">
          <UFormField
            :name="'prices.' + i + '.amount'"
            :label="price.currency + ' / ' + t(`products.${plan.intervals === 'year' ? 'year' : 'month'}`)"
            ><UInputNumber
              :model-value="price.amount / currencyScale(price.currency)"
              :step="1 / currencyScale(price.currency)"
              :format-options="{ style: 'currency', currency: price.currency }"
              @update:model-value="price.amount = Math.round(Number($event) * currencyScale(price.currency))"
          /></UFormField>
          <UFormField
            v-if="plan.intervals === 'both'"
            :name="'subscription.annual.' + price.currency"
            :label="price.currency + ' / ' + t('products.year')"
            ><UInputNumber
              :model-value="(plan.annual[price.currency] || 0) / currencyScale(price.currency)"
              :step="1 / currencyScale(price.currency)"
              :format-options="{ style: 'currency', currency: price.currency }"
              @update:model-value="
                plan.annual[price.currency] = Math.round(Number($event) * currencyScale(price.currency))
              "
          /></UFormField>
        </div>
      </UFormField>
      <USwitch v-model="plan.renew" :label="t('products.renew')" />
      <UFormField
        v-for="key in ['trialDays', 'reminderDays', 'graceDays'] as const"
        :key="key"
        :name="'subscription.' + key"
        :label="t(`products.${key}`)"
        ><UInputNumber v-model="plan[key]" :min="0" :max="key === 'graceDays' ? 60 : undefined"
      /></UFormField>
      <fieldset v-if="plan.graceDays > 1" class="space-y-3">
        <legend class="font-medium">{{ t('products.paymentRecovery') }}</legend>
        <p class="text-sm text-muted">{{ t('products.recoveryHelp') }}</p>
        <UFormField
          v-for="field in ['retryDays', 'paymentReminderDays'] as const"
          :key="field"
          :name="'subscription.' + field"
          :label="t(`products.${field}`)"
        >
          <USelectMenu
            :aria-label="t(`products.${field}`)"
            :model-value="schedule[field]"
            :items="dayOptions"
            value-key="value"
            multiple
            class="w-full"
            :placeholder="t('products.recoveryNone')"
            @update:model-value="plan[field] = $event"
          />
        </UFormField>
      </fieldset>
      <USwitch v-if="plan.trialDays" v-model="plan.requireCard" :label="t('products.requireCard')" />
      <UFormField
        name="subscription.fallback"
        :label="t('products.fallback')"
        :help="t(failed ? 'products.fallbackLoadFailed' : 'products.fallbackHelp')"
        :error="invalidFallback ? t('products.invalidFallback') : undefined"
      >
        <USelect
          :model-value="plan.fallback || '__none'"
          :items="fallbackItems"
          :loading="loading"
          class="w-full"
          @update:model-value="plan.fallback = $event === '__none' ? '' : $event"
        />
      </UFormField>
    </template>
  </div>
</template>
