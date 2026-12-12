<script setup lang="ts">
import { keyMatchesServiceFilter } from '../../../../shared/types'
import { useLuduManagement } from '../../../composables/useLuduManagement'

defineOptions({ name: 'LuduManagementCredentialsPage' })

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const {
  isEnabled,
  tenants,
  applications,
  services,
  keys,
  selectedTenantId,
  selectedTenant,
  loading,
  keysLoading,
  errorMessage,
  activeKeyCount,
  formatDateTime,
  loadTenantResources,
  loadOverview,
  createOrRotateKey,
  revokeKey
} = useLuduManagement()

const isKeyModalOpen = ref(false)
const createAsRotate = ref(false)
const selectedServiceFilter = ref<string>(typeof route.query.service === 'string' ? route.query.service : 'all')
const selectedAppFilter = ref<string>(typeof route.query.appKey === 'string' ? route.query.appKey : 'all')

const tenantOptions = computed(() =>
  tenants.value.map((tenant) => ({
    label: `${tenant.name} (${tenant.slug})`,
    value: tenant.tenantId
  }))
)

const serviceFilterOptions = computed(() => [
  { label: t('luduManagement.allServices'), value: 'all' },
  { label: t('luduManagement.multiService'), value: 'multi' },
  ...services.value.map((svc) => ({
    label: svc.displayName,
    value: svc.serviceKey
  }))
])

const filteredKeys = computed(() =>
  keys.value.filter((k) => {
    if (!keyMatchesServiceFilter(k, selectedServiceFilter.value)) {
      return false
    }
    if (selectedAppFilter.value !== 'all') {
      return (k.applicationId || '').toLowerCase() === selectedAppFilter.value.toLowerCase()
    }
    return true
  })
)

function openKeyModal(rotate: boolean) {
  createAsRotate.value = rotate
  isKeyModalOpen.value = true
}

function handleTenantChange(tenantId: string) {
  selectedAppFilter.value = 'all'
  void router.replace({ query: { ...route.query, tenantId, appKey: undefined } })
  void loadTenantResources(tenantId)
}

async function handleRevoke(keyId: string) {
  if (!selectedTenantId.value) {
    return
  }
  await revokeKey(selectedTenantId.value, keyId)
}

useSeoMeta({
  title: () => `${t('luduManagement.credentialsTitle')} · ${t('luduManagement.navigation')}`
})

onMounted(() => {
  const initialTenant = typeof route.query.tenantId === 'string' ? route.query.tenantId : undefined
  void loadOverview(initialTenant)
})
</script>

<template>
  <LuduWorkspace
    :title="t('luduManagement.credentialsTitle')"
    back="/admin/ludu-management"
    :description="t('luduManagement.credentialsSubtitle')"
  >
    <template v-if="isEnabled && selectedTenant" #actions>
      <UButton icon="i-lucide-rotate-cw" color="neutral" variant="outline" @click="openKeyModal(true)">
        {{ t('luduManagement.rotateKey') }}
      </UButton>
      <UButton icon="i-lucide-plus" @click="openKeyModal(false)">
        {{ t('luduManagement.createKey') }}
      </UButton>
    </template>

    <UAlert
      v-if="!isEnabled"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :title="t('luduManagement.disabledTitle')"
      :description="t('luduManagement.disabledDescription')"
    />

    <UAlert
      v-else-if="errorMessage"
      color="error"
      variant="subtle"
      icon="i-lucide-alert-circle"
      :title="errorMessage"
    />

    <template v-if="isEnabled">
      <div class="lm-box mb-6">
        <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <UFormField :label="t('luduManagement.selectTenantLabel')">
            <USelect
              :model-value="selectedTenantId"
              :items="tenantOptions"
              value-key="value"
              :loading="loading"
              :placeholder="t('luduManagement.selectTenantPlaceholder')"
              class="w-full md:max-w-md"
              @update:model-value="handleTenantChange"
            />
          </UFormField>

          <div v-if="selectedTenant" class="flex flex-wrap items-center gap-2">
            <UBadge
              :color="selectedTenant.organizationType === 'PROVIDER' ? 'primary' : 'neutral'"
              variant="subtle"
              size="md"
            >
              {{ selectedTenant.organizationType }}
            </UBadge>
            <UBadge color="success" variant="subtle" size="md">
              {{ t('luduManagement.activeKeysBadge', { count: activeKeyCount }) }}
            </UBadge>
          </div>
        </div>

        <div v-if="services.length > 0" class="mt-4 flex flex-wrap items-center gap-1.5 border-t border-default pt-4">
          <UButton
            v-for="option in serviceFilterOptions"
            :key="option.value"
            size="xs"
            :variant="selectedServiceFilter === option.value ? 'soft' : 'ghost'"
            :color="selectedServiceFilter === option.value ? 'primary' : 'neutral'"
            @click="selectedServiceFilter = option.value"
          >
            {{ option.label }}
          </UButton>
        </div>
        <div v-if="applications.length > 0" class="mt-3 flex flex-wrap items-center gap-1.5">
          <span class="mr-1 text-xs font-medium text-muted">{{ t('luduManagement.menu.applications') }}:</span>
          <UButton
            size="xs"
            :variant="selectedAppFilter === 'all' ? 'soft' : 'ghost'"
            :color="selectedAppFilter === 'all' ? 'primary' : 'neutral'"
            @click="selectedAppFilter = 'all'"
          >
            {{ t('luduManagement.allApplications') }}
          </UButton>
          <UButton
            v-for="app in applications"
            :key="app.applicationId"
            size="xs"
            :variant="selectedAppFilter === app.appKey ? 'soft' : 'ghost'"
            :color="selectedAppFilter === app.appKey ? 'primary' : 'neutral'"
            @click="selectedAppFilter = app.appKey"
          >
            {{ app.name }}
          </UButton>
        </div>
      </div>

      <UAlert
        color="info"
        variant="subtle"
        icon="i-lucide-shield-check"
        class="mb-6"
        :title="t('luduManagement.overlapPolicyTitle')"
        :description="t('luduManagement.overlapPolicyDescription')"
      />

      <div class="lm-box">
        <LuduCredentialsTable
          :keys="filteredKeys"
          :loading="loading || keysLoading"
          :format-date="formatDateTime"
          @revoke="handleRevoke"
          @create="openKeyModal(false)"
        />
      </div>

      <LuduKeyModal
        v-model:open="isKeyModalOpen"
        :tenant="selectedTenant"
        :applications="applications"
        :services="services"
        :rotate="createAsRotate"
        :default-service-key="selectedServiceFilter !== 'all' ? selectedServiceFilter : ''"
        :default-application-id="selectedAppFilter !== 'all' ? selectedAppFilter : ''"
        :submit-handler="createOrRotateKey"
      />
    </template>
  </LuduWorkspace>
</template>
