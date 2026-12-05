<script setup lang="ts">
import { z } from 'zod'
import { senderSchema, type SenderInput } from '../../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const { data, error } = await useAsyncData('marketing:sender', api.settings)
const { activeOrganizationId } = usePortalSession()
const origin = useRequestURL().origin
const webhookUrl = computed(
  () => `${origin}/api/marketing/webhooks/${encodeURIComponent(activeOrganizationId.value ?? '')}`
)
const state = reactive({
  email: data.value?.email ?? '',
  name: data.value?.name ?? '',
  address: data.value?.address ?? '',
  apiKey: '',
  webhookSecret: ''
})
const schema = useProductFormSchema(
  z.preprocess((input) => {
    const value = input as typeof state
    return { ...value, apiKey: value.apiKey || undefined, webhookSecret: value.webhookSecret || undefined }
  }, senderSchema)
)
const busy = ref(false)
const failure = ref(false)
const toast = useToast()
async function save(value: SenderInput) {
  busy.value = true
  failure.value = false
  try {
    data.value = await api.saveSettings(value)
    state.apiKey = ''
    state.webhookSecret = ''
    toast.add({ title: t('marketing.senderSaved'), color: 'success' })
  } catch {
    failure.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UCard class="max-w-3xl">
    <p class="mb-3 text-sm text-muted">{{ t('marketing.senderHelp') }}</p>
    <p class="mb-3 break-all text-sm">{{ webhookUrl }}</p>
    <MarketingAlert
      v-if="error || failure"
      color="error"
      :title="t(error ? 'marketing.loadFailed' : 'marketing.senderFailed')"
      class="mb-3"
    />
    <UForm :schema="schema" :state="state" novalidate class="space-y-4" @submit="save($event.data)">
      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField name="name" :label="t('marketing.senderName')" required
          ><UInput v-model="state.name" class="w-full"
        /></UFormField>
        <UFormField name="email" :label="t('marketing.senderEmail')" required
          ><UInput v-model="state.email" type="email" class="w-full"
        /></UFormField>
      </div>
      <UFormField name="address" :label="t('marketing.address')" required
        ><UTextarea v-model="state.address" class="w-full"
      /></UFormField>
      <UFormField name="apiKey" :label="t('marketing.apiKey')" :required="!data?.configured"
        ><UInput v-model="state.apiKey" type="password" autocomplete="new-password" class="w-full"
      /></UFormField>
      <UFormField name="webhookSecret" :label="t('marketing.webhookSecret')" :required="!data?.configured"
        ><UInput v-model="state.webhookSecret" type="password" autocomplete="new-password" class="w-full"
      /></UFormField>
      <div class="flex justify-end">
        <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton>
      </div>
    </UForm>
  </UCard>
</template>
