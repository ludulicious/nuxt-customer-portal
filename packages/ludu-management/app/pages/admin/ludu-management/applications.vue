<script setup lang="ts">
import { slugifyAppKey, type LuduApplicationDto } from '../../../../shared/types'
import { useLuduManagement } from '../../../composables/useLuduManagement'

defineOptions({ name: 'LuduManagementApplicationsPage' })

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const {
  isEnabled,
  tenants,
  applications,
  selectedTenantId,
  selectedTenant,
  loading,
  applicationsLoading,
  errorMessage,
  formatDateTime,
  loadApplications,
  loadOverview,
  upsertApplication
} = useLuduManagement()

const isModalOpen = ref(false)
const isEditing = ref(false)
const submitting = ref(false)
const formError = ref<string | null>(null)
const appKeyTouched = ref(false)

const formState = reactive<{
  name: string
  appKey: string
  environment: 'production' | 'staging' | 'development'
  isActive: boolean
}>({
  name: '',
  appKey: '',
  environment: 'production',
  isActive: true
})

const tenantOptions = computed(() =>
  tenants.value.map((tenant) => ({
    label: `${tenant.name} (${tenant.slug})`,
    value: tenant.tenantId
  }))
)

const environmentOptions = computed(() => [
  { label: t('luduManagement.environments.production'), value: 'production' },
  { label: t('luduManagement.environments.staging'), value: 'staging' },
  { label: t('luduManagement.environments.development'), value: 'development' }
])

watch(
  () => formState.name,
  (nextName) => {
    if (!isEditing.value && !appKeyTouched.value) {
      formState.appKey = slugifyAppKey(nextName)
    }
  }
)

function openCreateModal() {
  isEditing.value = false
  appKeyTouched.value = false
  formError.value = null
  formState.name = ''
  formState.appKey = ''
  formState.environment = 'production'
  formState.isActive = true
  isModalOpen.value = true
}

function openEditModal(app: LuduApplicationDto) {
  isEditing.value = true
  appKeyTouched.value = true
  formError.value = null
  formState.name = app.name
  formState.appKey = app.appKey
  formState.environment =
    app.environment === 'staging' || app.environment === 'development' ? app.environment : 'production'
  formState.isActive = app.isActive
  isModalOpen.value = true
}

function handleTenantChange(tenantId: string) {
  void router.replace({ query: { ...route.query, tenantId } })
  void loadApplications(tenantId)
}

async function handleSubmit() {
  if (!selectedTenantId.value) {
    return
  }
  if (!formState.name.trim() || !formState.appKey.trim()) {
    formError.value = t('luduManagement.applicationFieldsRequired')
    return
  }

  submitting.value = true
  formError.value = null
  try {
    await upsertApplication({
      tenantId: selectedTenantId.value,
      appKey: formState.appKey.trim().toLowerCase(),
      name: formState.name.trim(),
      environment: formState.environment,
      isActive: formState.isActive
    })
    isModalOpen.value = false
  } catch (err) {
    formError.value = err instanceof Error ? err.message : String(err)
  } finally {
    submitting.value = false
  }
}

function environmentBadgeColor(env: string): 'primary' | 'warning' | 'neutral' {
  if (env === 'production') {
    return 'primary'
  }
  if (env === 'staging') {
    return 'warning'
  }
  return 'neutral'
}

useSeoMeta({
  title: () => `${t('luduManagement.applicationsTitle')} · ${t('luduManagement.navigation')}`
})

onMounted(() => {
  const initialTenant = typeof route.query.tenantId === 'string' ? route.query.tenantId : undefined
  void loadOverview(initialTenant)
})
</script>

<template>
  <LuduWorkspace
    :title="t('luduManagement.applicationsTitle')"
    back="/admin/ludu-management"
    :description="t('luduManagement.applicationsSubtitle')"
  >
    <template v-if="isEnabled && selectedTenant" #actions>
      <UButton icon="i-lucide-plus" @click="openCreateModal">
        {{ t('luduManagement.addApplication') }}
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
            <UBadge color="neutral" variant="outline" size="md">
              {{ t('luduManagement.applicationsCount', { count: applications.length }) }}
            </UBadge>
          </div>
        </div>
      </div>

      <div v-if="(loading || applicationsLoading) && applications.length === 0" class="lm-tiles">
        <USkeleton class="h-36 rounded-xl" />
        <USkeleton class="h-36 rounded-xl" />
      </div>

      <div v-else-if="applications.length === 0" class="lm-box">
        <UEmpty
          icon="i-lucide-globe"
          :title="t('luduManagement.emptyApplicationsTitle')"
          :description="t('luduManagement.emptyApplications')"
          color="neutral"
          variant="naked"
        >
          <template #actions>
            <UButton icon="i-lucide-plus" size="sm" @click="openCreateModal">
              {{ t('luduManagement.addApplication') }}
            </UButton>
          </template>
        </UEmpty>
      </div>

      <div v-else class="lm-tiles">
        <article v-for="app in applications" :key="app.applicationId" class="lm-tile flex-col">
          <div class="flex w-full items-start justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <span class="lm-icon">
                <UIcon name="i-lucide-globe" class="size-5" />
              </span>
              <div class="min-w-0">
                <h2 class="truncate text-lg font-semibold text-highlighted" style="font-size: 1.15rem">
                  {{ app.name }}
                </h2>
                <p class="font-mono text-xs text-muted">{{ app.appKey }}</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <UBadge :color="environmentBadgeColor(app.environment)" variant="subtle" size="sm">
                {{ app.environment }}
              </UBadge>
              <UBadge :color="app.isActive ? 'success' : 'neutral'" variant="outline" size="sm">
                {{ app.isActive ? t('luduManagement.statusActive') : t('luduManagement.statusInactive') }}
              </UBadge>
            </div>
          </div>

          <div class="mt-4 flex w-full items-center justify-between border-t border-default pt-3 text-xs text-muted">
            <span>{{ formatDateTime(app.createdAtUtc) }}</span>
            <div class="flex items-center gap-2">
              <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-pencil" @click="openEditModal(app)">
                {{ t('luduManagement.editApplication') }}
              </UButton>
              <UButton
                size="xs"
                variant="link"
                trailing-icon="i-lucide-arrow-right"
                :to="{
                  path: '/admin/ludu-management/credentials',
                  query: { tenantId: selectedTenantId, appKey: app.appKey }
                }"
              >
                {{ t('luduManagement.keysForApplication') }}
              </UButton>
            </div>
          </div>
        </article>
      </div>

      <UModal
        v-if="isModalOpen"
        v-model:open="isModalOpen"
        :title="isEditing ? t('luduManagement.editApplication') : t('luduManagement.addApplication')"
        :description="selectedTenant ? `${selectedTenant.name} (${selectedTenant.slug})` : undefined"
      >
        <template #body>
          <form class="space-y-4" @submit.prevent="handleSubmit">
            <UAlert v-if="formError" color="error" variant="subtle" icon="i-lucide-alert-circle" :title="formError" />

            <UFormField :label="t('luduManagement.applicationNameLabel')" required>
              <UInput
                v-model="formState.name"
                :placeholder="t('luduManagement.applicationNamePlaceholder')"
                class="w-full"
              />
            </UFormField>

            <UFormField
              :label="t('luduManagement.applicationKeyLabel')"
              :help="t('luduManagement.applicationKeyHelp')"
              required
            >
              <UInput
                v-model="formState.appKey"
                :disabled="isEditing"
                :placeholder="t('luduManagement.applicationIdPlaceholder')"
                class="w-full font-mono text-sm"
                @input="appKeyTouched = true"
              />
            </UFormField>

            <UFormField :label="t('luduManagement.environmentLabel')">
              <USelect v-model="formState.environment" :items="environmentOptions" value-key="value" class="w-full" />
            </UFormField>

            <div class="flex items-center justify-between rounded-lg border border-default p-3">
              <div>
                <p class="text-sm font-medium text-highlighted">{{ t('luduManagement.applicationActiveLabel') }}</p>
                <p class="text-xs text-muted">{{ t('luduManagement.applicationActiveHelp') }}</p>
              </div>
              <USwitch v-model="formState.isActive" />
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <UButton variant="ghost" color="neutral" type="button" @click="isModalOpen = false">
                {{ t('luduManagement.cancel') }}
              </UButton>
              <UButton type="submit" :loading="submitting" icon="i-lucide-check">
                {{ t('luduManagement.saveApplication') }}
              </UButton>
            </div>
          </form>
        </template>
      </UModal>
    </template>
  </LuduWorkspace>
</template>
