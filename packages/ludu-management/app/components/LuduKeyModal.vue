<script setup lang="ts">
import {
  deriveServiceKeyFromScopes,
  type LuduApplicationDto,
  type LuduClientServiceCapabilityDto,
  type LuduIssuedApiKeyDto,
  type LuduTenantDto
} from '../../shared/types'
import { getLuduServiceIcon } from '../composables/useLuduManagement'

const TENANT_WIDE_VALUE = '__tenant_wide__'

interface Props {
  tenant: LuduTenantDto | null
  applications?: LuduApplicationDto[]
  services: LuduClientServiceCapabilityDto[]
  rotate?: boolean
  defaultServiceKey?: string
  defaultApplicationId?: string
  submitHandler: (payload: {
    tenantId: string
    serviceKey: string
    applicationId?: string
    credentialSetName?: string
    scopes: string[]
    rotate: boolean
  }) => Promise<LuduIssuedApiKeyDto>
}

const props = withDefaults(defineProps<Props>(), {
  applications: () => [],
  rotate: false,
  defaultServiceKey: '',
  defaultApplicationId: ''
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

const selectedScopes = ref<string[]>([])
const customScopesText = ref('')
const credentialSetName = ref('default')
const applicationId = ref(TENANT_WIDE_VALUE)

const applicationOptions = computed(() => [
  { label: t('luduManagement.tenantWideDefault'), value: TENANT_WIDE_VALUE },
  ...props.applications
    .filter((app) => app.isActive)
    .map((app) => ({
      label: `${app.name} (${app.appKey}) · ${app.environment}`,
      value: app.appKey
    }))
])

const serviceCatalog = computed(() => {
  if (props.services.length > 0) {
    return props.services.map((svc) => ({
      serviceKey: svc.serviceKey,
      displayName: svc.displayName,
      capabilities:
        svc.capabilities.length > 0 ? svc.capabilities : [`${svc.serviceKey}:ingest`, `${svc.serviceKey}:read`]
    }))
  }
  return [
    { serviceKey: 'analytics', displayName: 'Ludu Analytics', capabilities: ['analytics:ingest', 'analytics:read'] },
    {
      serviceKey: 'diagnostics',
      displayName: 'Ludu Diagnostics',
      capabilities: ['diagnostics:ingest', 'diagnostics:read']
    },
    { serviceKey: 'push', displayName: 'Ludu Push', capabilities: ['push:ingest', 'push:read'] },
    { serviceKey: 'workflows', displayName: 'Ludu Workflows', capabilities: ['workflows:ingest', 'workflows:read'] }
  ]
})

const allEffectiveScopes = computed(() => {
  const custom = customScopesText.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return Array.from(new Set([...selectedScopes.value, ...custom]))
})

const derivedServiceKey = computed(() => deriveServiceKeyFromScopes(allEffectiveScopes.value, '*'))

const selectedServiceCount = computed(() => {
  const set = new Set<string>()
  for (const scope of allEffectiveScopes.value) {
    const colon = scope.indexOf(':')
    if (colon > 0) {
      set.add(scope.slice(0, colon).toLowerCase())
    }
  }
  return set.size
})

function isScopeSelected(scope: string): boolean {
  return selectedScopes.value.includes(scope)
}

function toggleScope(scope: string, checked: boolean | 'indeterminate') {
  if (checked === true) {
    if (!selectedScopes.value.includes(scope)) {
      selectedScopes.value = [...selectedScopes.value, scope]
    }
  } else {
    selectedScopes.value = selectedScopes.value.filter((item) => item !== scope)
  }
}

function isServiceFullySelected(capabilities: string[]): boolean {
  return capabilities.length > 0 && capabilities.every((cap) => selectedScopes.value.includes(cap))
}

function toggleAllForService(capabilities: string[]) {
  if (isServiceFullySelected(capabilities)) {
    selectedScopes.value = selectedScopes.value.filter((item) => !capabilities.includes(item))
  } else {
    selectedScopes.value = Array.from(new Set([...selectedScopes.value, ...capabilities]))
  }
}

function selectAllServices() {
  const all = serviceCatalog.value.flatMap((svc) => svc.capabilities)
  selectedScopes.value = Array.from(new Set(all))
}

function clearAllScopes() {
  selectedScopes.value = []
  customScopesText.value = ''
}

watch(
  open,
  (isOpen) => {
    if (!isOpen) {
      return
    }
    issuedKey.value = null
    submitError.value = null
    credentialSetName.value = 'default'
    applicationId.value =
      props.defaultApplicationId &&
      props.applications.some((app) => app.appKey === props.defaultApplicationId && app.isActive)
        ? props.defaultApplicationId
        : TENANT_WIDE_VALUE
    customScopesText.value = ''

    if (props.defaultServiceKey && props.defaultServiceKey !== 'all' && props.defaultServiceKey !== 'multi') {
      const target = serviceCatalog.value.find(
        (svc) => svc.serviceKey.toLowerCase() === props.defaultServiceKey.toLowerCase()
      )
      selectedScopes.value = target ? [...target.capabilities] : []
    } else {
      selectedScopes.value = []
    }
  },
  { immediate: true }
)

async function handleSubmit() {
  if (!props.tenant) {
    return
  }
  if (allEffectiveScopes.value.length === 0) {
    submitError.value = t('luduManagement.scopesRequired')
    return
  }

  submitting.value = true
  submitError.value = null
  try {
    const resolvedAppId =
      applicationId.value === TENANT_WIDE_VALUE ? undefined : applicationId.value.trim() || undefined
    const result = await props.submitHandler({
      tenantId: props.tenant.tenantId,
      serviceKey: derivedServiceKey.value,
      applicationId: resolvedAppId,
      credentialSetName: credentialSetName.value.trim() || 'default',
      scopes: allEffectiveScopes.value,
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
    :ui="{ content: 'sm:max-w-2xl' }"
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
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <UBadge :color="issuedKey.serviceKey === '*' ? 'primary' : 'neutral'" variant="subtle" size="sm">
                {{ issuedKey.serviceKey === '*' ? t('luduManagement.multiService') : issuedKey.serviceKey }}
              </UBadge>
              <span class="text-xs font-medium text-muted">
                {{ t('luduManagement.activeSlot', { slot: issuedKey.activeSlot }) }}
              </span>
            </div>
            <UButton size="xs" icon="i-lucide-copy" variant="soft" @click="copySecret">
              {{ t('luduManagement.copySecret') }}
            </UButton>
          </div>
          <code class="block break-all font-mono text-xs text-highlighted select-all">
            {{ issuedKey.plaintextSecretOnce }}
          </code>
          <div v-if="issuedKey.scopes.length > 0" class="mt-3 flex flex-wrap gap-1 border-t border-default pt-2.5">
            <UBadge v-for="scope in issuedKey.scopes" :key="scope" color="neutral" variant="subtle" size="xs">
              {{ scope }}
            </UBadge>
          </div>
        </div>

        <div class="flex justify-end">
          <UButton @click="open = false">
            {{ t('luduManagement.done') }}
          </UButton>
        </div>
      </div>

      <form v-else class="space-y-5" @submit.prevent="handleSubmit">
        <UAlert v-if="submitError" color="error" variant="subtle" icon="i-lucide-alert-circle" :title="submitError" />

        <UAlert
          v-if="rotate"
          color="info"
          variant="subtle"
          icon="i-lucide-info"
          :title="t('luduManagement.rotateHelpTitle')"
          :description="t('luduManagement.rotateHelpDescription')"
        />

        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField :label="t('luduManagement.keySetNameLabel')" :help="t('luduManagement.keySetNameHelp')">
            <UInput
              v-model="credentialSetName"
              :placeholder="t('luduManagement.keySetNamePlaceholder')"
              class="w-full"
            />
          </UFormField>

          <UFormField
            :label="t('luduManagement.applicationIdLabel')"
            :help="t('luduManagement.applicationIdSelectHelp')"
          >
            <USelect v-model="applicationId" :items="applicationOptions" value-key="value" class="w-full" />
          </UFormField>
        </div>

        <div class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-sm font-medium text-highlighted">
                {{ t('luduManagement.serviceScopesTitle') }}
              </p>
              <p class="text-xs text-muted">
                {{ t('luduManagement.serviceScopesHelp') }}
              </p>
            </div>
            <div class="flex items-center gap-1">
              <UButton size="xs" variant="ghost" color="primary" type="button" @click="selectAllServices">
                {{ t('luduManagement.selectAll') }}
              </UButton>
              <UButton size="xs" variant="ghost" color="neutral" type="button" @click="clearAllScopes">
                {{ t('luduManagement.clearAll') }}
              </UButton>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div
              v-for="svc in serviceCatalog"
              :key="svc.serviceKey"
              class="rounded-lg border border-default bg-default p-3"
            >
              <div class="mb-2.5 flex items-center justify-between gap-2 border-b border-default pb-2">
                <div class="flex min-w-0 items-center gap-2">
                  <UIcon :name="getLuduServiceIcon(svc.serviceKey)" class="size-4 shrink-0 text-primary" />
                  <span class="truncate text-sm font-semibold text-highlighted">{{ svc.displayName }}</span>
                </div>
                <UButton size="xs" variant="link" type="button" @click="toggleAllForService(svc.capabilities)">
                  {{
                    isServiceFullySelected(svc.capabilities)
                      ? t('luduManagement.deselectService')
                      : t('luduManagement.selectService')
                  }}
                </UButton>
              </div>
              <div class="space-y-2">
                <UCheckbox
                  v-for="cap in svc.capabilities"
                  :key="cap"
                  :model-value="isScopeSelected(cap)"
                  :label="cap"
                  :ui="{ label: 'font-mono text-xs text-highlighted' }"
                  @update:model-value="(val) => toggleScope(cap, val)"
                />
              </div>
            </div>
          </div>
        </div>

        <UFormField :label="t('luduManagement.customScopesLabel')" :help="t('luduManagement.customScopesHelp')">
          <UInput
            v-model="customScopesText"
            :placeholder="t('luduManagement.customScopesPlaceholder')"
            class="w-full font-mono text-sm"
          />
        </UFormField>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-elevated px-3 py-2.5">
          <div class="flex items-center gap-2 text-xs">
            <UIcon
              :name="derivedServiceKey === '*' ? 'i-lucide-layers' : getLuduServiceIcon(derivedServiceKey)"
              class="size-4 text-primary"
            />
            <span v-if="allEffectiveScopes.length === 0" class="text-muted">
              {{ t('luduManagement.scopesRequired') }}
            </span>
            <span v-else-if="derivedServiceKey === '*'" class="font-medium text-highlighted">
              {{
                t('luduManagement.multiServiceSummary', {
                  services: Math.max(selectedServiceCount, 1),
                  scopes: allEffectiveScopes.length
                })
              }}
            </span>
            <span v-else class="font-medium text-highlighted">
              {{
                t('luduManagement.singleServiceSummary', {
                  service: derivedServiceKey,
                  scopes: allEffectiveScopes.length
                })
              }}
            </span>
          </div>

          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" type="button" @click="open = false">
              {{ t('luduManagement.cancel') }}
            </UButton>
            <UButton
              type="submit"
              :loading="submitting"
              :disabled="allEffectiveScopes.length === 0"
              :icon="rotate ? 'i-lucide-rotate-cw' : 'i-lucide-key-round'"
            >
              {{ rotate ? t('luduManagement.submitRotate') : t('luduManagement.submitCreate') }}
            </UButton>
          </div>
        </div>
      </form>
    </template>
  </UModal>
</template>
