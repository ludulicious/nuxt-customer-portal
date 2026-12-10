<script setup lang="ts">
import { z } from 'zod'
import {
  defaultSmtpPort,
  smtpHostSchema,
  type EmailProvider,
  type SmtpSecurity
} from '@nuxt-customer-portal/core/shared/smtp'
import type { PortalEmailLocale } from '@nuxt-customer-portal/core/shared/types/feature'
import type { PortalEmailSettings } from '../../../types/admin-email'
import { emailSettingsErrorMessage } from '../../../../shared/email-settings-error'

const props = defineProps<{ settings: PortalEmailSettings }>()
const { t } = useI18n()
const toast = useToast()
const busy = ref(false)
const state = reactive({
  provider: props.settings.provider as EmailProvider,
  apiKey: '',
  smtpHost: props.settings.smtp.host,
  smtpPort: props.settings.smtp.port,
  smtpSecurity: props.settings.smtp.security as SmtpSecurity,
  smtpUsername: props.settings.smtp.username,
  smtpPassword: '',
  clearSmtpPassword: false,
  fromName: props.settings.fromName,
  fromEmail: props.settings.fromEmail,
  defaultLocale: props.settings.defaultLocale
})
const credential = reactive({
  provider: props.settings.provider as EmailProvider,
  configured: props.settings.configured,
  keyLastFour: props.settings.keyLastFour,
  smtpHasPassword: props.settings.smtp.hasPassword
})
const providerStatus = ref<{
  provider: EmailProvider
  verifiedDomains: string[]
  connectionOk?: boolean
  smtp?: PortalEmailSettings['smtp']
} | null>(null)
const providerError = ref('')
const senderDomain = computed(() => state.fromEmail.trim().split('@')[1]?.toLowerCase() || '')
const senderVerified = computed(
  () => Boolean(senderDomain.value) && Boolean(providerStatus.value?.verifiedDomains.includes(senderDomain.value))
)
const activeStatusMatchesSelection = computed(() => state.provider === credential.provider)
const providerOptions = computed(() => [
  {
    value: 'RESEND' as EmailProvider,
    label: t('admin.email.providers.resend'),
    description: t('admin.email.providers.resendDescription')
  },
  {
    value: 'SMTP' as EmailProvider,
    label: t('admin.email.providers.smtp'),
    description: t('admin.email.providers.smtpDescription')
  }
])
const securityOptions = computed(() => [
  { label: t('admin.email.smtpSecurityOptions.starttls'), value: 'STARTTLS' as SmtpSecurity },
  { label: t('admin.email.smtpSecurityOptions.tls'), value: 'TLS' as SmtpSecurity },
  { label: t('admin.email.smtpSecurityOptions.none'), value: 'NONE' as SmtpSecurity }
])
const localeOptions = [
  { label: 'English', value: 'en' as PortalEmailLocale },
  { label: 'Nederlands', value: 'nl' as PortalEmailLocale }
]

watch(
  () => state.smtpSecurity,
  (security) => {
    if ([25, 465, 587].includes(Number(state.smtpPort))) {
      state.smtpPort = defaultSmtpPort(security)
    }
  }
)

const schema = z
  .object({
    provider: z.enum(['RESEND', 'SMTP']),
    apiKey: z.string(),
    smtpHost: z.string(),
    smtpPort: z.coerce.number().int().min(1).max(65535),
    smtpSecurity: z.enum(['STARTTLS', 'TLS', 'NONE']),
    smtpUsername: z.string().trim().max(320),
    smtpPassword: z.string().max(500),
    clearSmtpPassword: z.boolean(),
    fromName: z.string().trim().max(200),
    fromEmail: z.string().trim().email(t('admin.email.validation.fromEmail')).max(320),
    defaultLocale: z.enum(['en', 'nl'])
  })
  .superRefine((value, ctx) => {
    if (value.provider === 'RESEND') {
      if (value.apiKey && value.apiKey.trim().length < 8) {
        ctx.addIssue({ code: 'custom', path: ['apiKey'], message: t('admin.email.validation.apiKey') })
      }
      return
    }
    if (!smtpHostSchema.safeParse(value.smtpHost).success) {
      ctx.addIssue({ code: 'custom', path: ['smtpHost'], message: t('admin.email.validation.smtpHost') })
    }
  })

const save = async () => {
  busy.value = true
  try {
    const result = await $fetch<PortalEmailSettings, string>('/api/admin/email/provider', {
      method: 'PUT',
      body: {
        provider: state.provider,
        apiKey: state.provider === 'RESEND' ? state.apiKey || undefined : undefined,
        smtp:
          state.provider === 'SMTP'
            ? {
                host: state.smtpHost.trim(),
                port: Number(state.smtpPort),
                security: state.smtpSecurity,
                username: state.smtpUsername.trim(),
                password: state.smtpPassword || undefined,
                clearPassword: state.clearSmtpPassword || undefined
              }
            : undefined,
        fromName: state.fromName,
        fromEmail: state.fromEmail,
        defaultLocale: state.defaultLocale
      }
    })
    state.apiKey = ''
    state.smtpPassword = ''
    state.clearSmtpPassword = false
    credential.provider = result.provider
    credential.configured = result.configured
    credential.keyLastFour = result.keyLastFour
    credential.smtpHasPassword = result.smtp.hasPassword
    providerStatus.value = null
    providerError.value = ''
    if (result.configured) {
      await checkProvider(false)
    }
    toast.add({ title: t('admin.email.saved'), color: 'success' })
  } catch (error) {
    toast.add({ title: t('admin.email.saveFailed'), description: emailSettingsErrorMessage(error), color: 'error' })
  } finally {
    busy.value = false
  }
}

const checkProvider = async (notify = true) => {
  busy.value = true
  providerError.value = ''
  try {
    const result = await $fetch<
      {
        provider: EmailProvider
        verifiedDomains: string[]
        connectionOk?: boolean
        smtp?: PortalEmailSettings['smtp']
      },
      string
    >('/api/admin/email/provider')
    providerStatus.value = result
    if (notify) {
      if (result.provider === 'SMTP') {
        toast.add({ title: t('admin.email.smtpVerified'), color: 'success' })
      } else {
        toast.add({
          title: t(senderVerified.value ? 'admin.email.senderDomainVerified' : 'admin.email.senderDomainUnverified'),
          color: senderVerified.value ? 'success' : 'warning'
        })
      }
    }
  } catch (error) {
    providerStatus.value = null
    providerError.value = emailSettingsErrorMessage(error) || String(error)
    if (notify) {
      toast.add({ title: t('admin.email.providerInvalid'), description: providerError.value, color: 'error' })
    }
  } finally {
    busy.value = false
  }
}

if (credential.configured) {
  await checkProvider(false)
}
</script>

<template>
  <UForm :schema="schema" :state="state" novalidate class="space-y-6" @submit="save">
    <UCard>
      <template #header>
        <h2 class="font-semibold">{{ t('admin.email.provider') }}</h2>
      </template>
      <UFormField name="provider" :label="t('admin.email.deliveryMethod')" class="mb-5">
        <URadioGroup
          v-model="state.provider"
          :items="providerOptions"
          variant="card"
          orientation="horizontal"
          :ui="{ fieldset: 'grid gap-3 sm:grid-cols-2' }"
        />
      </UFormField>

      <UAlert
        v-if="activeStatusMatchesSelection && providerStatus && providerStatus.provider === 'SMTP'"
        class="mb-4"
        color="success"
        icon="i-lucide-badge-check"
        :title="t('admin.email.smtpVerified')"
        variant="outline"
      >
        <template #description>
          <p>
            {{
              t('admin.email.smtpVerifiedDescription', {
                host: providerStatus.smtp?.host || state.smtpHost,
                port: providerStatus.smtp?.port || state.smtpPort
              })
            }}
          </p>
          <UButton
            type="button"
            class="mt-2"
            color="neutral"
            variant="solid"
            size="xs"
            icon="i-lucide-refresh-cw"
            :loading="busy"
            @click="checkProvider()"
          >
            {{ t('admin.email.checkAgain') }}
          </UButton>
        </template>
      </UAlert>

      <UAlert
        v-else-if="activeStatusMatchesSelection && providerStatus && providerStatus.provider === 'RESEND'"
        class="mb-4"
        :color="senderVerified ? 'success' : 'warning'"
        :icon="senderVerified ? 'i-lucide-badge-check' : 'i-lucide-triangle-alert'"
        :title="t(senderVerified ? 'admin.email.senderDomainVerified' : 'admin.email.senderDomainUnverified')"
        variant="outline"
      >
        <template #description>
          <p>
            {{
              t(
                senderVerified
                  ? 'admin.email.senderDomainVerifiedDescription'
                  : 'admin.email.senderDomainUnverifiedDescription',
                { domain: senderDomain || state.fromEmail }
              )
            }}
          </p>
          <p v-if="providerStatus.verifiedDomains.length" class="mt-1 text-xs">
            {{ t('admin.email.verifiedDomains', { domains: providerStatus.verifiedDomains.join(', ') }) }}
          </p>
          <UButton
            type="button"
            class="mt-2"
            color="neutral"
            variant="solid"
            size="xs"
            icon="i-lucide-refresh-cw"
            :loading="busy"
            @click="checkProvider()"
          >
            {{ t('admin.email.checkAgain') }}
          </UButton>
        </template>
      </UAlert>

      <UAlert
        v-else-if="activeStatusMatchesSelection && providerError"
        class="mb-4"
        color="error"
        icon="i-lucide-circle-alert"
        :title="t('admin.email.providerInvalid')"
        :description="providerError"
        variant="outline"
      >
        <template #actions>
          <UButton
            type="button"
            color="neutral"
            variant="solid"
            size="xs"
            icon="i-lucide-refresh-cw"
            :loading="busy"
            @click="checkProvider()"
          >
            {{ t('admin.email.checkAgain') }}
          </UButton>
        </template>
      </UAlert>

      <div class="grid gap-4 md:grid-cols-2">
        <template v-if="state.provider === 'RESEND'">
          <UFormField
            name="apiKey"
            :label="
              credential.keyLastFour
                ? t('admin.email.replaceKey', { suffix: credential.keyLastFour })
                : t('admin.email.apiKey')
            "
            class="md:col-span-2"
          >
            <UInput v-model="state.apiKey" type="password" autocomplete="new-password" class="w-full" />
          </UFormField>
        </template>

        <template v-else>
          <UFormField name="smtpHost" :label="t('admin.email.smtpHost')" required>
            <UInput v-model="state.smtpHost" placeholder="smtp.example.com" class="w-full" />
          </UFormField>
          <div class="grid gap-4 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
            <UFormField name="smtpSecurity" :label="t('admin.email.smtpSecurity')" required>
              <USelect v-model="state.smtpSecurity" :items="securityOptions" class="w-full" />
            </UFormField>
            <UFormField name="smtpPort" :label="t('admin.email.smtpPort')" required>
              <UInput v-model.number="state.smtpPort" type="number" min="1" max="65535" class="w-full" />
            </UFormField>
          </div>
          <UFormField name="smtpUsername" :label="t('admin.email.smtpUsername')">
            <UInput v-model="state.smtpUsername" autocomplete="off" class="w-full" />
          </UFormField>
          <UFormField
            name="smtpPassword"
            :label="credential.smtpHasPassword ? t('admin.email.smtpPasswordReplace') : t('admin.email.smtpPassword')"
          >
            <UInput v-model="state.smtpPassword" type="password" autocomplete="new-password" class="w-full" />
            <UCheckbox
              v-if="credential.smtpHasPassword"
              v-model="state.clearSmtpPassword"
              class="mt-2"
              :label="t('admin.email.smtpClearPassword')"
            />
          </UFormField>
        </template>

        <UFormField name="fromName" :label="t('admin.email.fromName')">
          <UInput v-model="state.fromName" class="w-full" />
        </UFormField>
        <UFormField name="fromEmail" :label="t('admin.email.fromEmail')" required>
          <UInput v-model="state.fromEmail" type="email" class="w-full" />
        </UFormField>
        <UFormField name="defaultLocale" :label="t('admin.email.defaultLocale')">
          <USelect v-model="state.defaultLocale" :items="localeOptions" class="w-full" />
        </UFormField>
      </div>

      <UButton
        v-if="!credential.configured || !activeStatusMatchesSelection"
        type="button"
        class="mt-4"
        color="neutral"
        variant="outline"
        icon="i-lucide-badge-check"
        :disabled="!credential.configured || !activeStatusMatchesSelection"
        :loading="busy"
        @click="checkProvider()"
      >
        {{ t(state.provider === 'SMTP' ? 'admin.email.testSmtpConnection' : 'admin.email.validateProvider') }}
      </UButton>
    </UCard>
    <div class="flex justify-end">
      <UButton type="submit" icon="i-lucide-save" class="ml-auto flex min-w-28 justify-center" :loading="busy">{{
        t('admin.email.saveProvider')
      }}</UButton>
    </div>
  </UForm>
</template>
