<script setup lang="ts">
import { z } from 'zod'
import { defaultSmtpPort, type SmtpSecurity } from '@nuxt-customer-portal/core/shared/smtp'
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
  provider: (data.value?.provider ?? 'resend') as 'resend' | 'smtp',
  email: data.value?.email ?? '',
  name: data.value?.name ?? '',
  address: data.value?.address ?? '',
  apiKey: '',
  webhookSecret: '',
  smtpHost: data.value?.smtp?.host ?? '',
  smtpPort: data.value?.smtp?.port ?? 587,
  smtpSecurity: (data.value?.smtp?.security ?? 'STARTTLS') as SmtpSecurity,
  smtpUsername: data.value?.smtp?.username ?? '',
  smtpPassword: '',
  clearSmtpPassword: false
})

const providerOptions = computed(() => [
  {
    value: 'resend' as const,
    label: t('marketing.senderProviders.resend'),
    description: t('marketing.senderProviders.resendDescription')
  },
  {
    value: 'smtp' as const,
    label: t('marketing.senderProviders.smtp'),
    description: t('marketing.senderProviders.smtpDescription')
  }
])
const securityOptions = computed(() => [
  { label: t('marketing.smtpSecurityOptions.starttls'), value: 'STARTTLS' as SmtpSecurity },
  { label: t('marketing.smtpSecurityOptions.tls'), value: 'TLS' as SmtpSecurity },
  { label: t('marketing.smtpSecurityOptions.none'), value: 'NONE' as SmtpSecurity }
])

watch(
  () => state.smtpSecurity,
  (security) => {
    if ([25, 465, 587].includes(Number(state.smtpPort))) {
      state.smtpPort = defaultSmtpPort(security)
    }
  }
)

const schema = useProductFormSchema(
  z.preprocess((input) => {
    const value = input as typeof state
    if (value.provider === 'smtp') {
      return {
        provider: 'smtp' as const,
        email: value.email,
        name: value.name,
        address: value.address,
        smtpHost: value.smtpHost.trim(),
        smtpPort: value.smtpPort,
        smtpSecurity: value.smtpSecurity,
        smtpUsername: value.smtpUsername.trim() || undefined,
        smtpPassword: value.smtpPassword || undefined,
        clearSmtpPassword: value.clearSmtpPassword || undefined
      }
    }
    return {
      provider: 'resend' as const,
      email: value.email,
      name: value.name,
      address: value.address,
      apiKey: value.apiKey || undefined,
      webhookSecret: value.webhookSecret || undefined
    }
  }, senderSchema)
)

const busy = ref(false)
const failureMessage = ref('')
const toast = useToast()

async function save(value: SenderInput) {
  busy.value = true
  failureMessage.value = ''
  try {
    data.value = await api.saveSettings(value)
    state.apiKey = ''
    state.webhookSecret = ''
    state.smtpPassword = ''
    state.clearSmtpPassword = false
    toast.add({ title: t('marketing.senderSaved'), color: 'success' })
  } catch (cause) {
    const detail = (cause as { data?: { message?: string }; statusMessage?: string })?.data?.message
    failureMessage.value = detail || t('marketing.senderFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UCard class="max-w-3xl">
    <MarketingAlert
      v-if="error || failureMessage"
      color="error"
      :title="error ? t('marketing.loadFailed') : failureMessage"
      class="mb-4"
    />
    <UForm :schema="schema" :state="state" novalidate class="space-y-4" @submit="save($event.data)">
      <UFormField name="provider" :label="t('marketing.deliveryMethod')">
        <URadioGroup
          v-model="state.provider"
          :items="providerOptions"
          variant="card"
          orientation="horizontal"
          :ui="{ fieldset: 'grid gap-3 sm:grid-cols-2' }"
        />
      </UFormField>

      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField name="name" :label="t('marketing.senderName')" required>
          <UInput v-model="state.name" class="w-full" />
        </UFormField>
        <UFormField name="email" :label="t('marketing.senderEmail')" required>
          <UInput v-model="state.email" type="email" class="w-full" />
        </UFormField>
      </div>

      <UFormField name="address" :label="t('marketing.address')" required>
        <UTextarea v-model="state.address" class="w-full" />
      </UFormField>

      <template v-if="state.provider === 'resend'">
        <div class="rounded-lg border border-default bg-elevated/40 p-3 text-sm">
          <p class="text-muted">{{ t('marketing.senderHelp') }}</p>
          <p class="mt-1 break-all font-mono text-xs text-default">{{ webhookUrl }}</p>
        </div>
        <UFormField name="apiKey" :label="t('marketing.apiKey')" :required="!data?.hasApiKey">
          <UInput v-model="state.apiKey" type="password" autocomplete="new-password" class="w-full" />
        </UFormField>
        <UFormField name="webhookSecret" :label="t('marketing.webhookSecret')" :required="!data?.hasWebhookSecret">
          <UInput v-model="state.webhookSecret" type="password" autocomplete="new-password" class="w-full" />
        </UFormField>
      </template>

      <template v-else>
        <p class="rounded-lg border border-default bg-elevated/40 p-3 text-sm text-muted">
          {{ t('marketing.smtpHelp') }}
        </p>
        <div class="grid gap-3 sm:grid-cols-2">
          <UFormField name="smtpHost" :label="t('marketing.smtpHost')" required>
            <UInput v-model="state.smtpHost" placeholder="smtp.example.com" class="w-full" />
          </UFormField>
          <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
            <UFormField name="smtpSecurity" :label="t('marketing.smtpSecurity')" required>
              <USelect v-model="state.smtpSecurity" :items="securityOptions" class="w-full" />
            </UFormField>
            <UFormField name="smtpPort" :label="t('marketing.smtpPort')" required>
              <UInput v-model.number="state.smtpPort" type="number" min="1" max="65535" class="w-full" />
            </UFormField>
          </div>
          <UFormField name="smtpUsername" :label="t('marketing.smtpUsername')">
            <UInput v-model="state.smtpUsername" autocomplete="off" class="w-full" />
          </UFormField>
          <UFormField
            name="smtpPassword"
            :label="data?.smtp?.hasPassword ? t('marketing.smtpPasswordReplace') : t('marketing.smtpPassword')"
          >
            <UInput v-model="state.smtpPassword" type="password" autocomplete="new-password" class="w-full" />
            <UCheckbox
              v-if="data?.smtp?.hasPassword"
              v-model="state.clearSmtpPassword"
              class="mt-2"
              :label="t('marketing.smtpClearPassword')"
            />
          </UFormField>
        </div>
      </template>

      <div class="flex justify-end">
        <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton>
      </div>
    </UForm>
  </UCard>
</template>
