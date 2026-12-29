<script setup lang="ts">
import { countryCodes } from '../../shared/countries'
import type { CheckoutBilling } from '../../shared/validation'

const props = withDefaults(
  defineProps<{
    authenticated?: boolean
    clients?: { id: string; name: string }[]
    canBuyAsBusiness?: boolean
    personalAddress?: string
    registration?: boolean
    emailLocked?: boolean
  }>(),
  { clients: () => [], personalAddress: '', canBuyAsBusiness: true }
)
const billing = defineModel<CheckoutBilling>({ required: true })
const { t, locale } = useI18n()
const displayNameCustomized = ref(false)
const countryOptions = computed(() => {
  const names = new Intl.DisplayNames(locale.value, { type: 'region' })
  return countryCodes
    .map((value) => ({ value, label: `${names.of(value) || value} (${value})` }))
    .sort((a, b) => a.label.localeCompare(b.label, locale.value))
})
function toggleBuyerType() {
  billing.value.type = billing.value.type === 'person' ? 'organization' : 'person'
}
watch(
  () => billing.value.type,
  (type) => {
    billing.value.clientId = ''
    if (type === 'person') {
      displayNameCustomized.value = false
      billing.value.name = [billing.value.firstName.trim(), billing.value.lastName.trim()].filter(Boolean).join(' ')
      if (!props.registration) {
        billing.value.address = props.personalAddress
      }
    }
  }
)
watch(
  () => [billing.value.firstName, billing.value.lastName],
  () => {
    if ((props.registration || billing.value.type === 'person') && !displayNameCustomized.value) {
      billing.value.name = [billing.value.firstName.trim(), billing.value.lastName.trim()].filter(Boolean).join(' ')
    }
  }
)
</script>

<template>
  <UFormField v-if="authenticated && canBuyAsBusiness" name="billing.type" :label="t('products.buyingAs')"
    ><USelect
      v-model="billing.type"
      class="w-full"
      :items="[
        { value: 'person', label: t('products.person') },
        { value: 'organization', label: t('products.organization') }
      ]"
  /></UFormField>
  <UFormField
    v-if="billing.type === 'organization' && clients.length"
    name="billing.clientId"
    :label="t('products.billingClient')"
    ><USelect
      v-model="billing.clientId"
      class="w-full"
      :items="[
        { value: '', label: t('products.newBusiness') },
        ...clients.map((client) => ({ value: client.id, label: client.name }))
      ]"
  /></UFormField>
  <div class="field-grid">
    <template v-if="registration || billing.type === 'person'">
      <UFormField name="billing.firstName" :label="t('products.firstName')" required
        ><UInput v-model="billing.firstName" autocomplete="given-name" :autofocus="!registration" class="w-full"
      /></UFormField>
      <UFormField name="billing.lastName" :label="t('products.lastName')" required
        ><UInput v-model="billing.lastName" autocomplete="family-name" class="w-full"
      /></UFormField>
    </template>
    <UFormField v-if="!registration" name="billing.name" :label="t('products.yourName')"
      ><UInput
        v-model="billing.name"
        autocomplete="name"
        class="w-full"
        @update:model-value="displayNameCustomized = true"
    /></UFormField>
    <UFormField name="billing.email" :class="{ 'col-span-full': registration }" required :label="t('products.email')"
      ><UInput v-model="billing.email" type="email" :readonly="emailLocked" autocomplete="email" class="w-full"
    /></UFormField>
    <UFormField
      name="billing.address"
      required
      :eager-validation="registration"
      :label="t('products.address')"
      class="col-span-full"
      ><UTextarea v-model="billing.address" autocomplete="street-address" class="w-full"
    /></UFormField>
    <UFormField name="billing.country" required :label="t('products.country')" class="col-span-full"
      ><USelectMenu
        v-model="billing.country"
        :aria-label="t('products.country')"
        :items="countryOptions"
        value-key="value"
        :placeholder="t('products.selectCountry')"
        class="w-full"
    /></UFormField>
    <div v-if="!authenticated && canBuyAsBusiness" class="col-span-full">
      <UButton
        v-if="billing.type === 'person'"
        type="button"
        color="neutral"
        variant="link"
        class="buyer-type-link text-sm p-0"
        @click="toggleBuyerType"
        >{{ t('products.buyingAsCompany') }}</UButton
      >
      <UButton
        v-else
        type="button"
        color="neutral"
        variant="soft"
        icon="i-lucide-arrow-left"
        class="cursor-pointer"
        @click="toggleBuyerType"
        >{{ t('products.switchToPrivatePurchase') }}</UButton
      >
    </div>
    <template v-if="billing.type === 'organization'">
      <UFormField name="billing.company" required :label="t('products.company')"
        ><UInput v-model="billing.company" autocomplete="organization" class="w-full"
      /></UFormField>
      <UFormField name="billing.vatNumber" :label="t('products.vatNumber')"
        ><UInput v-model="billing.vatNumber" class="w-full"
      /></UFormField>
    </template>
  </div>
</template>

<style scoped>
.buyer-type-link {
  width: fit-content;
  cursor: pointer;
  color: var(--checkout-muted);
  text-underline-offset: 3px;
  transition: color 150ms ease;
}
.buyer-type-link:hover {
  color: var(--checkout-display);
  text-decoration: underline;
}
.buyer-type-link:focus-visible {
  color: var(--checkout-display);
  text-decoration: underline;
  outline: 2px solid var(--checkout-focus);
  outline-offset: 4px;
}
.field-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 20px;
}
@media (max-width: 480px) {
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
