<script setup lang="ts">
import { z } from 'zod'
import type { Product } from '../../shared/types'

const props = defineProps<{ product: Product; disabled?: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const api = useProducts()
const { data, error, status } = await useAsyncData('product-checkout-form-options', api.checkoutFormOptions)
const choices = computed(() => [
  { value: 'none', label: t('products.checkoutForms.none') },
  ...(data.value?.forms ?? []).map((form) => ({ value: form.id, label: form.name }))
])
const schema = z.object({ formId: z.union([z.uuid(), z.literal('none')]) })
const state = reactive({ formId: 'none' })
watch(
  () => props.product.checkoutFormId,
  (id) => (state.formId = id ?? 'none'),
  { immediate: true }
)
const busy = ref(false)
const failed = ref(false)
async function save() {
  busy.value = true
  failed.value = false
  try {
    await api.setProductCheckoutForm(props.product.id, state.formId === 'none' ? null : state.formId)
    emit('saved')
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UCard>
    <template #header
      ><h2 class="font-semibold">{{ t('products.checkoutForms.defaultForm') }}</h2></template
    >
    <UAlert v-if="failed || error" class="mb-3" color="error" :title="t('products.checkoutForms.saveFailed')" />
    <UForm :schema="schema" :state="state" novalidate class="flex flex-wrap items-end gap-3" @submit="save">
      <UFormField name="formId" :label="t('products.checkoutForms.form')">
        <USelect
          v-model="state.formId"
          :items="choices"
          :disabled="disabled || status === 'pending' || !!error"
          class="min-w-48"
        />
      </UFormField>
      <UButton
        type="submit"
        :loading="busy"
        :disabled="disabled || state.formId === (product.checkoutFormId ?? 'none')"
      >
        {{ t('products.save') }}
      </UButton>
    </UForm>
  </UCard>
</template>
