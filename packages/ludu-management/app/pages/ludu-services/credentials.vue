<script setup lang="ts">
import { keyMatchesServiceFilter } from '../../../shared/types'
import { useClientLuduManagement } from '../../composables/useClientLuduManagement'

defineOptions({ name: 'ClientLuduCredentialsPage' })

const route = useRoute()
const { t } = useI18n()

const {
  isEnabled,
  linked,
  canManage,
  tenant,
  applications,
  services,
  keys,
  loading,
  errorMessage,
  activeKeyCount,
  formatDateTime,
  loadClientState,
  createOrRotateKey,
  revokeKey
} = useClientLuduManagement()

const isKeyModalOpen = ref(false)
const createAsRotate = ref(false)
const selectedServiceFilter = ref<string>(typeof route.query.service === 'string' ? route.query.service : 'all')
const selectedAppFilter = ref<string>(typeof route.query.appKey === 'string' ? route.query.appKey : 'all')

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
  if (!canManage.value) {
    return
  }
  createAsRotate.value = rotate
  isKeyModalOpen.value = true
}

useSeoMeta({
  title: () => `${t('luduManagement.credentialsTitle')} · ${t('luduManagement.navigation')}`
})

onMounted(() => {
  void loadClientState()
})
</script>

<template>
  <LuduWorkspace :title="t('luduManagement.credentialsTitle')" :description="t('luduManagement.credentialsSubtitle')">
    <template v-if="isEnabled && linked && canManage" #actions>
      <UButton icon="i-lucide-globe" color="neutral" variant="ghost" to="/ludu-services/applications">
        {{ t('luduManagement.menu.applications') }}
      </UButton>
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

    <div v-else-if="loading && !tenant" class="space-y-4">
      <USkeleton class="h-24 rounded-xl" />
      <USkeleton class="h-52 rounded-xl" />
    </div>

    <div v-else-if="!linked" class="lm-box">
      <UEmpty
        icon="i-lucide-layers"
        :title="t('luduManagement.clientNotLinkedTitle')"
        :description="t('luduManagement.clientNotLinkedDescription')"
        color="neutral"
        variant="naked"
      />
    </div>

    <template v-else>
      <div class="lm-box mb-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div v-if="tenant">
            <p class="text-sm font-semibold text-highlighted">{{ tenant.name }}</p>
            <p class="font-mono text-xs text-muted">{{ tenant.slug }}</p>
          </div>
          <UBadge color="success" variant="subtle" size="md">
            {{ t('luduManagement.activeKeysBadge', { count: activeKeyCount }) }}
          </UBadge>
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
          :loading="loading"
          :readonly="!canManage"
          :format-date="formatDateTime"
          @revoke="revokeKey"
          @create="openKeyModal(false)"
        />
      </div>

      <LuduKeyModal
        v-model:open="isKeyModalOpen"
        :tenant="tenant"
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
