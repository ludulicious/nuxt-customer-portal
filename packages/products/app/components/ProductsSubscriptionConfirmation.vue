<script setup lang="ts">
import { formatMoney } from '../../shared/money'
import { subscriptionBenefits } from '../../shared/subscription-benefits'
import type { useSubscriptionReview } from '../composables/useSubscriptionReview'

const props = defineProps<{ flow: ReturnType<typeof useSubscriptionReview>; checkout?: boolean }>()
const { t, locale } = useI18n()
const { account, busy, cancelling, date, execute, preview, price, reset, schema, selected, state, trial } = props.flow
const quote = computed(() => (selected.value ? account.value?.prices?.[selected.value.version] : undefined))
const submitLabel = computed(() => {
  const plan = selected.value
  if (!props.checkout || preview.value || !plan) {
    return t('products.sub_confirm')
  }
  if (plan.interval === 'free') {
    return t('products.joinFree')
  }
  if (trial(plan)) {
    return t(plan.requireCard ? 'products.addPaymentMethod' : 'products.startTrial')
  }
  return t('products.continueWithPayment')
})
</script>

<template>
  <UForm
    v-if="account && selected"
    :schema="schema"
    :state="state"
    novalidate
    :class="checkout ? 'billing-form' : 'space-y-3'"
    @submit="execute()"
  >
    <h2 v-if="!checkout" class="font-semibold">{{ cancelling ? t('products.sub_cancel') : selected.title }}</h2>
    <template v-if="preview">
      <p>{{ t('products.sub_due') }} · {{ formatMoney(preview.amount, preview.currency, locale) }}</p>
      <p>
        {{ t('products.sub_effective') }} · {{ date(preview.at) }} ·
        {{ preview.target ? preview.target.title + ' · ' + price(preview.target) : t('products.sub_ends') }}
        <span v-if="preview.target && preview.target.interval !== 'free'">
          · {{ t(`products.${preview.target.taxBehavior}`) }}</span
        >
      </p>
      <ul v-if="preview.target?.rights.length" class="list-disc ps-5">
        <li v-for="(benefit, index) in subscriptionBenefits(preview.target, locale)" :key="index">
          {{ benefit }}
        </li>
      </ul>
    </template>
    <template v-else>
      <p>
        {{ price(selected)
        }}<span v-if="selected.interval !== 'free'"> · {{ t(`products.${selected.taxBehavior}`) }}</span>
      </p>
      <ul v-if="!checkout && selected.rights.length" class="list-disc ps-5">
        <li v-for="(benefit, index) in subscriptionBenefits(selected, locale)" :key="index">{{ benefit }}</li>
      </ul>
      <p v-if="trial(selected)">
        {{
          t('products.sub_conversion', {
            days: trial(selected),
            date: new Date(Date.now() + trial(selected) * 86400000).toLocaleDateString(locale)
          })
        }}
        {{ t(selected.requireCard ? 'products.trialCard' : 'products.sub_noCard') }}
        {{ t('products.sub_trialCancel') }}
      </p>
      <p v-if="selected.interval !== 'free'">
        {{ t(selected.renew ? 'products.sub_automatic' : 'products.sub_once') }}
      </p>
    </template>
    <UFormField v-for="field in account.choices" :key="field.key" :name="'choices.' + field.key" :label="field.label"
      ><USelect v-model="state.choices[field.key]" :items="field.options"
    /></UFormField>
    <p v-if="quote && !cancelling" class="text-sm">
      {{
        t('products.subscriptionTotal', {
          total: formatMoney(quote.total, selected.currency, locale),
          tax: formatMoney(quote.tax, selected.currency, locale),
          period: t(`products.${selected.interval}`)
        })
      }}
    </p>
    <p v-else-if="!preview && selected.interval !== 'free'" class="text-sm">{{ t('products.subscriptionAddress') }}</p>
    <UFormField name="agreed"
      ><UCheckbox
        v-model="state.agreed"
        :label="
          t(
            !cancelling && selected.interval !== 'free' && (selected.renew || trial(selected))
              ? 'products.subscriptionAuthorization'
              : 'products.sub_agree'
          )
        "
    /></UFormField>
    <div class="flex gap-2">
      <UButton v-if="!checkout" variant="outline" color="neutral" @click="reset">{{ t('products.cancel') }}</UButton
      ><UButton
        type="submit"
        :block="checkout"
        :size="checkout ? 'xl' : 'md'"
        :loading="busy"
        :disabled="!state.agreed"
        >{{ submitLabel }}</UButton
      >
    </div>
  </UForm>
</template>
