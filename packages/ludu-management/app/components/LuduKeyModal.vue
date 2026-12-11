<script setup lang="ts">
import { z } from 'zod'
import type { LuduIssuedApiKeyDto, LuduServiceDto, LuduTenantDto } from '../../shared/types'
import { getDefaultScopesForService } from '../composables/useLuduManagement'

interface Props {
  tenant: LuduTenantDto | null
  services: LuduServiceDto[]
  rotate?: boolean
  defaultServiceKey?: string
  submitHandler: (payload: {
    tenantId: string
    serviceKey: string
    applicationId?: string
    scopes: string[]
    rotate: boolean
  }) => Promise<LuduIssuedApiKeyDto>
}

const props = withDefaults(defineProps<Props>(), {
  rotate: false,
  defaultServiceKey: ''
})

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  issued: [secret: LuduIssuedApiKeyDto]
}>()

const { t } = useI18n()
const toast = useToast()

const submitting = ref(false)
const submitError = ref<string | null>(null)
const issuedKey = ref<LuduIssuedApiKeyDto | null>(null)

const keyFormSchema = z.object({
  serviceKey: z.string().min(1),
  applicationId: z.string().optional(),
  scopesText: z.string().min(1)
})

const serviceOptions = computed(() => {
  if (props.services.length > 0) {
    return props.services.map((svc) => ({
      label: `${svc.displayName} (${svc.serviceKey})`,
      value: svc.serviceKey
    }))
  }
  return [
    { label: 'Push (push)', value: 'push' },
    { label: 'Diagnostics (diagnostics)', value: 'diagnostics' },
    { label: 'Analytics (analytics)', value: 'analytics' },
    { label: 'Workflows (workflows)', value: 'workflows' }
  ]
})

const formState = reactive({
  serviceKey: 'push',
  applicationId: '',
  scopesText: ''
})

watch(
  open,
  (isOpen) => {
    if (!isOpen) {
      return
    }
    issuedKey.value = null
    submitError.value = null
    const initialService = props.defaultServiceKey || serviceOptions.value[0]?.value || 'push'
    formState.serviceKey = initialService
    formState.applicationId = ''
    formState.scopesText = getDefaultScopesForService(initialService, props.services)
  },
  { immediate: true }
)

watch(
  () => formState.serviceKey,
  (nextService) => {
    if (nextService) {
      formState.scopesText = getDefaultScopesForService(nextService, props.services)
    }
  }
)

async function handleSubmit() {
  if (!props.tenant) {
    return
  }
  submitting.value = true
  submitError.value = null
  const scopes = formState.scopesText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  try {
    const result = await props.submitHandler({
      tenantId: props.tenant.tenantId,
      serviceKey: formState.serviceKey,
      applicationId: formState.applicationId.trim() || undefined,
      scopes,
      rotate: props.rotate
    })
    issuedKey.value = result
    emit('issued', result)
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : String(err)
  } finally {
    submitting.value = false
  }
}

async function copySecret() {
  if (!issuedKey.value) {
    return
  }
  try {
    await navigator.clipboard.writeText(issuedKey.value.plaintextSecretOnce)
    toast.add({
      title: t('luduManagement.secretCopied'),
      color: 'success',
      icon: 'i-lucide-check'
    })
  } catch {
    toast.add({
      title: t('luduManagement.copyFailed'),
      color: 'error'
    })
  }
}
</script>

<template>
  <UModal
    v-if="open"
    v-model:open="open"
    :title="rotate ? t('luduManagement.rotateKey') : t('luduManagement.createKey')"
    :description="tenant ? `${tenant.name} (${tenant.slug})` : undefined"
  >
    <template #body>
      <div v-if="issuedKey" class="space-y-4">
        <UAlert
          color="warning"
          variant="subtle"
          icon="i-lucide-alert-triangle"
          :title="t('luduManagement.oneTimeSecretTitle')"
          :description="t('luduManagement.oneTimeSecretDescription')"
        />

        <div class="rounded-lg border border-default bg-elevated p-3">
          <div class="mb-2 flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-muted">
              {{ issuedKey.serviceKey }} · {{ t('luduManagement.activeSlot', { slot: issuedKey.activeSlot }) }}
            </span>
            <UButton size="xs" icon="i-lucide-copy" variant="soft" @click="copySecret">
              {{ t('luduManagement.copySecret') }}
            </UButton>
          </div>
          <code class="block break-all font-mono text-xs text-highlighted select-all">
            {{ issuedKey.plaintextSecretOnce }}
          </code>
        </div>

        <div class="flex justify-end">
          <UButton @click="open = false">
            {{ t('luduManagement.done') }}
          </UButton>
        </div>
      </div>

      <UForm v-else :schema="keyFormSchema" :state="formState" class="space-y-4" novalidate @submit="handleSubmit">
        <UAlert v-if="submitError" color="error" variant="subtle" icon="i-lucide-alert-circle" :title="submitError" />

        <UAlert
          v-if="rotate"
          color="info"
          variant="subtle"
          icon="i-lucide-info"
          :title="t('luduManagement.rotateHelpTitle')"
          :description="t('luduManagement.rotateHelpDescription')"
        />

        <UFormField name="serviceKey" :label="t('luduManagement.serviceKeyLabel')" required>
          <USelect v-model="formState.serviceKey" :items="serviceOptions" value-key="value" class="w-full" />
        </UFormField>

        <UFormField
          name="applicationId"
          :label="t('luduManagement.applicationIdLabel')"
          :help="t('luduManagement.applicationIdHelp')"
        >
          <UInput
            v-model="formState.applicationId"
            :placeholder="t('luduManagement.applicationIdPlaceholder')"
            class="w-full"
          />
        </UFormField>

        <UFormField name="scopesText" :label="t('luduManagement.scopesLabel')" required>
          <UInput v-model="formState.scopesText" class="w-full font-mono text-sm" />
        </UFormField>

        <div class="flex justify-end gap-2 pt-2">
          <UButton variant="ghost" color="neutral" @click="open = false">
            {{ t('luduManagement.cancel') }}
          </UButton>
          <UButton type="submit" :loading="submitting" :icon="rotate ? 'i-lucide-rotate-cw' : 'i-lucide-key-round'">
            {{ rotate ? t('luduManagement.submitRotate') : t('luduManagement.submitCreate') }}
          </UButton>
        </div>
      </UForm>
    </template>
  </UModal>
</template>
