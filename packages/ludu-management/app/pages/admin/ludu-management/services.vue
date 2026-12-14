<script setup lang="ts">
import { getLuduServiceIcon, useLuduManagement } from '../../../composables/useLuduManagement'

defineOptions({ name: 'LuduManagementServicesPage' })

const { t } = useI18n()
const { isEnabled, hasLoaded, services, loading, errorMessage, formatDateTime, copyToClipboard, loadPage } =
  useLuduManagement()

const searchQuery = ref('')

const filteredServices = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) {
    return services.value
  }
  return services.value.filter(
    (svc) =>
      svc.displayName.toLowerCase().includes(q) ||
      svc.serviceKey.toLowerCase().includes(q) ||
      svc.baseUrl.toLowerCase().includes(q) ||
      svc.capabilities.some((cap) => cap.toLowerCase().includes(q))
  )
})

useSeoMeta({
  title: () => `${t('luduManagement.servicesTitle')} · ${t('luduManagement.navigation')}`
})

await loadPage('services')
</script>

<template>
  <LuduWorkspace
    :title="t('luduManagement.servicesTitle')"
    back="/admin/ludu-management"
    :description="t('luduManagement.servicesSubtitle')"
  >
    <template v-if="isEnabled" #actions>
      <UButton
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="outline"
        :loading="loading"
        @click="loadPage('services')"
      >
        {{ t('luduManagement.refresh') }}
      </UButton>
      <UButton icon="i-lucide-key-round" to="/admin/ludu-management/credentials">
        {{ t('luduManagement.manageCredentials') }}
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

    <template v-if="hasLoaded">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <UInput
          v-model="searchQuery"
          icon="i-lucide-search"
          :placeholder="t('luduManagement.searchServices')"
          class="w-full sm:max-w-xs"
        />
        <span class="lm-note">
          {{ t('luduManagement.servicesCount', { count: filteredServices.length }) }}
        </span>
      </div>

      <div v-if="loading && services.length === 0" class="lm-tiles">
        <USkeleton class="h-44 rounded-xl" />
        <USkeleton class="h-44 rounded-xl" />
      </div>

      <UEmpty
        v-else-if="filteredServices.length === 0"
        icon="i-lucide-server"
        :title="t('luduManagement.emptyServicesTitle')"
        :description="t('luduManagement.emptyServices')"
        color="neutral"
        variant="outline"
      />

      <div v-else class="lm-tiles">
        <article v-for="svc in filteredServices" :key="svc.serviceId" class="lm-tile flex-col">
          <div class="flex w-full items-start justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <span class="lm-icon">
                <UIcon :name="getLuduServiceIcon(svc.serviceKey)" class="size-5" />
              </span>
              <div class="min-w-0">
                <h2 class="truncate text-lg font-semibold text-highlighted" style="font-size: 1.15rem">
                  {{ svc.displayName }}
                </h2>
                <p class="font-mono text-xs text-muted">{{ svc.serviceKey }}</p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <UBadge :color="svc.isHealthy ? 'success' : 'warning'" variant="subtle" size="sm">
                {{ svc.isHealthy ? t('luduManagement.statusHealthy') : t('luduManagement.statusDegraded') }}
              </UBadge>
              <UBadge color="neutral" variant="outline" size="sm">v{{ svc.version }}</UBadge>
            </div>
          </div>

          <div class="mt-4 flex w-full items-center justify-between gap-2 rounded-lg bg-elevated px-3 py-2">
            <code class="truncate font-mono text-xs text-highlighted">{{ svc.baseUrl }}</code>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-copy"
              :aria-label="t('luduManagement.copyEndpoint')"
              @click="copyToClipboard(svc.baseUrl, t('luduManagement.endpointCopied'))"
            />
          </div>

          <div v-if="svc.capabilities.length > 0" class="mt-3 flex flex-wrap gap-1.5">
            <UBadge v-for="cap in svc.capabilities" :key="cap" color="neutral" variant="subtle" size="sm">
              {{ cap }}
            </UBadge>
          </div>

          <div class="mt-4 flex w-full items-center justify-between border-t border-default pt-3 text-xs text-muted">
            <span>{{ t('luduManagement.lastSeen', { date: formatDateTime(svc.lastSeenAtUtc) }) }}</span>
            <UButton
              size="xs"
              variant="link"
              trailing-icon="i-lucide-arrow-right"
              :to="{ path: '/admin/ludu-management/credentials', query: { service: svc.serviceKey } }"
            >
              {{ t('luduManagement.keysForService') }}
            </UButton>
          </div>
        </article>
      </div>
    </template>
  </LuduWorkspace>
</template>
