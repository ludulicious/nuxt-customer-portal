<script setup lang="ts">
import { z } from 'zod'
import type { LuduApiKeyMetadataDto, LuduIssuedApiKeyDto, LuduServiceDto, LuduTenantDto } from '../../../shared/types'

const { t } = useI18n()
const config = useRuntimeConfig()
const isEnabled = computed(() =>
  Boolean((config.public as { luduManagement?: { enabled?: boolean } }).luduManagement?.enabled)
)

const tenants = ref<LuduTenantDto[]>([])
const services = ref<LuduServiceDto[]>([])
const keys = ref<LuduApiKeyMetadataDto[]>([])
const selectedTenantId = ref<string>('')
const loading = ref(false)
const errorMessage = ref<string | null>(null)

const isCreateModalOpen = ref(false)
const createAsRotate = ref(false)
const issuedSecret = ref<LuduIssuedApiKeyDto | null>(null)

const keyFormSchema = z.object({
  serviceKey: z.string().min(1),
  applicationId: z.string().optional(),
  scopesText: z.string().min(1)
})

const keyFormState = reactive({
  serviceKey: 'push',
  applicationId: '',
  scopesText: 'push:send,push:read'
})

const apiFetch = $fetch as <T>(url: string, opts?: Record<string, unknown>) => Promise<T>

async function loadOverview() {
  if (!isEnabled.value) {
    return
  }

  loading.value = true
  errorMessage.value = null
  try {
    const [tenantRes, serviceRes] = await Promise.all([
      apiFetch<{ tenants: LuduTenantDto[] }>('/api/ludu-management/tenants'),
      apiFetch<{ services: LuduServiceDto[] }>('/api/ludu-management/services')
    ])
    tenants.value = tenantRes.tenants
    services.value = serviceRes.services
    if (!selectedTenantId.value && tenants.value.length > 0) {
      selectedTenantId.value = tenants.value[0]!.tenantId
    }
    if (selectedTenantId.value) {
      await loadKeys(selectedTenantId.value)
    }
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err)
  } finally {
    loading.value = false
  }
}

async function loadKeys(tenantId: string) {
  selectedTenantId.value = tenantId
  const res = await apiFetch<{ keys: LuduApiKeyMetadataDto[] }>('/api/ludu-management/credentials', {
    query: { tenantId }
  })
  keys.value = res.keys
}

async function syncPortalOrganizations() {
  loading.value = true
  errorMessage.value = null
  try {
    await apiFetch('/api/ludu-management/tenants/sync', { method: 'POST' })
    await loadOverview()
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err)
  } finally {
    loading.value = false
  }
}

function openKeyModal(rotate: boolean) {
  createAsRotate.value = rotate
  isCreateModalOpen.value = true
}

async function submitKeyForm() {
  if (!selectedTenantId.value) {
    return
  }

  errorMessage.value = null
  const scopes = keyFormState.scopesText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  try {
    issuedSecret.value = await apiFetch<LuduIssuedApiKeyDto>('/api/ludu-management/credentials', {
      method: 'POST',
      body: {
        tenantId: selectedTenantId.value,
        serviceKey: keyFormState.serviceKey,
        applicationId: keyFormState.applicationId || undefined,
        scopes,
        rotate: createAsRotate.value
      }
    })
    isCreateModalOpen.value = false
    await loadKeys(selectedTenantId.value)
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err)
  }
}

async function revokeKey(keyId: string) {
  if (!selectedTenantId.value) {
    return
  }

  errorMessage.value = null
  try {
    await apiFetch(`/api/ludu-management/credentials/${encodeURIComponent(keyId)}/revoke`, {
      method: 'POST',
      body: { tenantId: selectedTenantId.value }
    })
    await loadKeys(selectedTenantId.value)
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : String(err)
  }
}

onMounted(() => {
  void loadOverview()
})
</script>

<template>
  <div class="space-y-6 p-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold">
          {{ t('luduManagement.title') }}
        </h1>
        <p class="text-sm text-muted">
          {{ t('luduManagement.subtitle') }}
        </p>
      </div>
      <UButton v-if="isEnabled" icon="i-lucide-refresh-cw" :loading="loading" @click="syncPortalOrganizations">
        {{ t('luduManagement.syncTenants') }}
      </UButton>
    </div>

    <UAlert
      v-if="!isEnabled"
      color="neutral"
      variant="subtle"
      :title="t('luduManagement.disabledTitle')"
      :description="t('luduManagement.disabledDescription')"
    />

    <UAlert v-if="errorMessage" color="error" variant="subtle" :title="errorMessage" />

    <UAlert
      v-if="issuedSecret"
      color="warning"
      variant="subtle"
      :title="t('luduManagement.oneTimeSecretTitle')"
      :description="`${t('luduManagement.oneTimeSecretDescription')} ${issuedSecret.plaintextSecretOnce}`"
    />

    <template v-if="isEnabled">
      <div class="grid gap-6 lg:grid-cols-2">
        <UCard>
          <template #header>
            <h2 class="font-medium">
              {{ t('luduManagement.tenantsTitle') }}
            </h2>
          </template>
          <p v-if="tenants.length === 0" class="text-sm text-muted">
            {{ t('luduManagement.emptyTenants') }}
          </p>
          <div v-else class="space-y-2">
            <UButton
              v-for="tenant in tenants"
              :key="tenant.tenantId"
              block
              :variant="selectedTenantId === tenant.tenantId ? 'solid' : 'ghost'"
              color="neutral"
              class="justify-between"
              @click="loadKeys(tenant.tenantId)"
            >
              <span>{{ tenant.name }} ({{ tenant.slug }})</span>
              <UBadge variant="subtle">
                {{ tenant.organizationType }}
              </UBadge>
            </UButton>
          </div>
        </UCard>

        <UCard>
          <template #header>
            <h2 class="font-medium">
              {{ t('luduManagement.servicesTitle') }}
            </h2>
          </template>
          <p v-if="services.length === 0" class="text-sm text-muted">
            {{ t('luduManagement.emptyServices') }}
          </p>
          <div v-else class="space-y-2">
            <div
              v-for="svc in services"
              :key="svc.serviceId"
              class="flex items-center justify-between rounded border border-default p-3"
            >
              <div>
                <div class="font-medium">
                  {{ svc.displayName }}
                </div>
                <div class="text-xs text-muted">
                  {{ svc.baseUrl }}
                </div>
              </div>
              <UBadge :color="svc.isHealthy ? 'success' : 'warning'">
                {{ svc.version }}
              </UBadge>
            </div>
          </div>
        </UCard>
      </div>

      <UCard v-if="selectedTenantId">
        <template #header>
          <div class="flex items-center justify-between gap-2">
            <h2 class="font-medium">
              {{ t('luduManagement.credentialsTitle') }}
            </h2>
            <div class="flex gap-2">
              <UButton size="sm" icon="i-lucide-plus" @click="openKeyModal(false)">
                {{ t('luduManagement.createKey') }}
              </UButton>
              <UButton size="sm" variant="outline" icon="i-lucide-rotate-cw" @click="openKeyModal(true)">
                {{ t('luduManagement.rotateKey') }}
              </UButton>
            </div>
          </div>
        </template>

        <p v-if="keys.length === 0" class="text-sm text-muted">
          {{ t('luduManagement.emptyKeys') }}
        </p>
        <div v-else class="space-y-2">
          <div
            v-for="key in keys"
            :key="key.keyId"
            class="flex flex-wrap items-center justify-between gap-2 rounded border border-default p-3"
          >
            <div>
              <div class="font-mono text-sm">{{ key.keyPrefix }}...</div>
              <div class="text-xs text-muted">{{ key.serviceKey }} · {{ key.scopes.join(', ') }}</div>
            </div>
            <div class="flex items-center gap-2">
              <UBadge v-if="!key.isRevoked && key.activeSlot" color="success">
                {{ t('luduManagement.activeSlot', { slot: key.activeSlot }) }}
              </UBadge>
              <UBadge :color="key.isRevoked ? 'error' : 'success'">
                {{ key.isRevoked ? t('luduManagement.statusRevoked') : t('luduManagement.statusActive') }}
              </UBadge>
              <UButton v-if="!key.isRevoked" size="xs" color="error" variant="soft" @click="revokeKey(key.keyId)">
                {{ t('luduManagement.revokeKey') }}
              </UButton>
            </div>
          </div>
        </div>
      </UCard>
    </template>

    <UModal
      v-if="isCreateModalOpen"
      v-model:open="isCreateModalOpen"
      :title="createAsRotate ? t('luduManagement.rotateKey') : t('luduManagement.createKey')"
    >
      <template #body>
        <UForm :schema="keyFormSchema" :state="keyFormState" class="space-y-4" novalidate @submit="submitKeyForm">
          <UFormField name="serviceKey" :label="t('luduManagement.serviceKeyLabel')">
            <UInput v-model="keyFormState.serviceKey" />
          </UFormField>
          <UFormField name="applicationId" :label="t('luduManagement.applicationIdLabel')">
            <UInput v-model="keyFormState.applicationId" />
          </UFormField>
          <UFormField name="scopesText" :label="t('luduManagement.scopesLabel')">
            <UInput v-model="keyFormState.scopesText" />
          </UFormField>
          <div class="flex justify-end gap-2">
            <UButton variant="ghost" color="neutral" @click="isCreateModalOpen = false">
              {{ t('luduManagement.cancel') }}
            </UButton>
            <UButton type="submit">
              {{ t('luduManagement.submitCreate') }}
            </UButton>
          </div>
        </UForm>
      </template>
    </UModal>
  </div>
</template>
