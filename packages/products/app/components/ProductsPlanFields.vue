<script setup lang="ts">
import type { Plan } from '../../shared/subscriptions'
import { currencyScale } from '../../shared/money'

const plan = defineModel<Plan>({ required: true })
defineProps<{ free: boolean; prices: { currency: string; amount: number }[] }>()
const { t } = useI18n()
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
      <UFormField name="subscription.intervals" :label="t('products.intervals')"
        ><USelect
          v-model="plan.intervals"
          class="w-full"
          :items="['month', 'year', 'both'].map((value) => ({ value, label: t(`products.${value}`) }))"
      /></UFormField>
      <UFormField name="subscription.annual">
        <div v-for="(price, i) in prices" :key="price.currency" class="grid gap-3">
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
        ><UInputNumber v-model="plan[key]" :min="0"
      /></UFormField>
      <USwitch v-if="plan.trialDays" v-model="plan.requireCard" :label="t('products.requireCard')" />
      <UFormField name="subscription.fallback" :label="t('products.fallback')"
        ><UInput v-model="plan.fallback" class="w-full"
      /></UFormField>
    </template>
  </div>
</template>
