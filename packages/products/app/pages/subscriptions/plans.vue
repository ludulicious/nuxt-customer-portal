<script setup lang="ts">
import { changePlans } from '../../../shared/subscription-account'

definePageMeta({ key: (route) => route.fullPath })
const { t, locale } = useI18n()
const family = useRoute().query.family
const flow = useSubscriptionReview({ readOffer: false })
const { account, allowed, confirmation, error, newPlans, refresh, reset, saved, selected } = flow
const current = computed(() => account.value?.subscriptions.find((s) => s.family === family))
const groups = computed(() => {
  if (family !== undefined) {
    const plans = current.value && account.value ? changePlans(current.value, account.value.plans) : []
    return plans.length ? [plans] : []
  }
  return [...new Set(newPlans.value.map((p) => p.family))].map((key) => newPlans.value.filter((p) => p.family === key))
})
const title = computed(() => t(family === undefined ? 'products.sub_choose' : 'products.sub_change'))
useSeoMeta({ title })
await refresh()
</script>

<template>
  <ProductsShell icon="i-lucide-layers" :title="title">
    <template #back>
      <UButton to="/subscriptions" icon="i-lucide-arrow-left" variant="link" color="neutral" class="self-start px-0">
        {{ t('products.sub_back') }}
      </UButton>
    </template>
    <template #actions>
      <UBadge v-if="account?.mode === 'sandbox'" color="warning" variant="subtle" class="text-highlighted"
        >Sandbox</UBadge
      >
    </template>
    <div class="space-y-5 wrap-anywhere">
      <UAlert v-if="!allowed" color="warning" :title="t('products.sub_restricted')" />
      <UAlert v-if="error" color="error" :title="error" />
      <template v-if="account">
        <UAlert
          v-if="saved"
          color="success"
          icon="i-lucide-circle-check"
          :title="t('products.saved')"
          :description="
            current?.data.scheduled?.terms
              ? t('products.sub_startsOn', {
                  plan: current.data.scheduled.terms.title,
                  date: new Date(current.data.scheduled.at).toLocaleDateString(locale, { dateStyle: 'long' })
                })
              : undefined
          "
        />
        <div
          v-else-if="selected"
          ref="confirmation"
          tabindex="-1"
          class="mx-auto max-w-2xl scroll-mt-24 rounded-xl focus:outline-none"
          @keydown.esc="reset"
        >
          <UCard><ProductsSubscriptionConfirmation :flow="flow" /></UCard>
        </div>
        <UAlert v-else-if="!groups.length" color="info" :title="t('products.sub_noChanges')" />
        <div v-show="!selected && !saved" class="space-y-5">
          <ProductsSubscriptionPricing
            v-for="plans in groups"
            :key="plans[0]!.family"
            :plans="plans"
            :current="current"
            :flow="flow"
          />
        </div>
      </template>
    </div>
  </ProductsShell>
</template>
