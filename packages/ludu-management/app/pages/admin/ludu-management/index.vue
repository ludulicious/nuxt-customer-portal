<script setup lang="ts">
import { getLuduServiceIcon, useLuduManagement } from '../../../composables/useLuduManagement'

defineOptions({ name: 'LuduManagementOverviewPage' })

const { t } = useI18n()
const {
  isEnabled,
  hasLoaded,
  tenants,
  services,
  loading,
  syncing,
  errorMessage,
  healthyServiceCount,
  loadPage,
  syncPortalOrganizations
} = useLuduManagement()

const tenantSearch = ref('')

const filteredTenants = computed(() => {
  const q = tenantSearch.value.trim().toLowerCase()
  if (!q) {
    return tenants.value
  }
  return tenants.value.filter(
    (tenant) =>
      tenant.name.toLowerCase().includes(q) ||
      tenant.slug.toLowerCase().includes(q) ||
      tenant.organizationType.toLowerCase().includes(q)
  )
})

const providerCount = computed(() => tenants.value.filter((item) => item.organizationType === 'PROVIDER').length)
const clientCount = computed(() => tenants.value.filter((item) => item.organizationType !== 'PROVIDER').length)

useSeoMeta({
  title: () => t('luduManagement.title')
})

await loadPage('overview')
</script>

<template>
  <LuduWorkspace :title="t('luduManagement.title')" :description="t('luduManagement.subtitle')">
    <template v-if="isEnabled" #actions>
      <UButton
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="outline"
        :loading="syncing"
        @click="syncPortalOrganizations"
      >
        {{ t('luduManagement.syncTenants') }}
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

    <UAlert v-else-if="errorMessage" color="error" variant="subtle" icon="i-lucide-alert-circle" :title="errorMessage">
      <template #actions>
        <UButton size="xs" variant="outline" color="error" :loading="loading" @click="loadPage('overview')">
          {{ t('luduManagement.retry') }}
        </UButton>
      </template>
    </UAlert>

    <template v-if="hasLoaded">
      <section class="lm-hero">
        <div class="lm-hero-copy">
          <span class="flex items-center gap-2 text-sm font-medium text-primary">
            <UIcon name="i-lucide-layers" class="size-4" />
            {{ t('luduManagement.heroEyebrow') }}
          </span>
          <h2>
            {{
              t('luduManagement.heroHeadline', {
                services: healthyServiceCount,
                tenants: tenants.length
              })
            }}
          </h2>
          <p class="lm-note">
            {{ t('luduManagement.heroDescription') }}
          </p>
          <div class="lm-stat-strip">
            <div class="lm-stat">
              <b>{{ tenants.length }}</b>
              <small>{{ t('luduManagement.stats.tenants', { providers: providerCount, clients: clientCount }) }}</small>
            </div>
            <div class="lm-stat">
              <b>{{ healthyServiceCount }} / {{ services.length }}</b>
              <small>{{ t('luduManagement.stats.servicesHealthy') }}</small>
            </div>
            <div class="lm-stat">
              <b>2</b>
              <small>{{ t('luduManagement.stats.maxOverlapKeys') }}</small>
            </div>
          </div>
          <div class="flex flex-wrap gap-2 pt-1">
            <UButton to="/admin/ludu-management/credentials" trailing-icon="i-lucide-arrow-right">
              {{ t('luduManagement.openCredentials') }}
            </UButton>
            <UButton to="/admin/ludu-management/services" variant="ghost" color="neutral">
              {{ t('luduManagement.viewAllServices') }}
            </UButton>
          </div>
        </div>

        <div aria-hidden="true" class="lm-art">
          <div class="lm-paper">
            <div class="mb-3 flex items-center justify-between border-b border-default pb-2">
              <span class="flex items-center gap-2 text-xs font-semibold tracking-wide text-primary uppercase">
                <UIcon name="i-lucide-activity" class="size-3.5" />
                {{ t('luduManagement.controlPlane') }}
              </span>
              <UBadge color="success" variant="subtle" size="xs">
                {{ t('luduManagement.statusOnline') }}
              </UBadge>
            </div>
            <div v-if="services.length > 0" class="space-y-2.5">
              <div
                v-for="svc in services.slice(0, 4)"
                :key="svc.serviceId"
                class="flex items-center justify-between gap-2 text-sm"
              >
                <span class="flex min-w-0 items-center gap-2 truncate font-medium text-highlighted">
                  <span
                    class="size-2 shrink-0 rounded-full"
                    :class="svc.isHealthy ? 'bg-emerald-500' : 'bg-amber-500'"
                  />
                  <span class="truncate">{{ svc.displayName }}</span>
                </span>
                <span class="font-mono text-xs text-muted">v{{ svc.version }}</span>
              </div>
            </div>
            <div v-else class="space-y-2 py-2">
              <div class="h-3 w-3/4 rounded bg-elevated" />
              <div class="h-3 w-1/2 rounded bg-elevated" />
              <div class="h-3 w-2/3 rounded bg-elevated" />
            </div>
          </div>
        </div>
      </section>

      <div class="lm-grid">
        <section>
          <div class="lm-bar">
            <h2>{{ t('luduManagement.tenantsTitle') }}</h2>
            <UInput
              v-model="tenantSearch"
              icon="i-lucide-search"
              size="sm"
              :placeholder="t('luduManagement.searchTenants')"
              class="w-full sm:w-56"
            />
          </div>

          <div v-if="loading && tenants.length === 0" class="space-y-2">
            <USkeleton class="h-16 w-full rounded-lg" />
            <USkeleton class="h-16 w-full rounded-lg" />
            <USkeleton class="h-16 w-full rounded-lg" />
          </div>

          <p v-else-if="filteredTenants.length === 0" class="lm-box lm-note">
            {{ tenantSearch ? t('luduManagement.emptyFilteredTenants') : t('luduManagement.emptyTenants') }}
          </p>

          <div v-else>
            <NuxtLink
              v-for="tenant in filteredTenants"
              :key="tenant.tenantId"
              :to="{ path: '/admin/ludu-management/credentials', query: { tenantId: tenant.tenantId } }"
              class="lm-row"
            >
              <UAvatar :alt="tenant.name" size="sm" />
              <div class="lm-row-main">
                <strong class="truncate">{{ tenant.name }}</strong>
                <span class="lm-note font-mono text-xs">{{ tenant.slug }}</span>
              </div>
              <UBadge
                :color="tenant.organizationType === 'PROVIDER' ? 'primary' : 'neutral'"
                variant="subtle"
                size="sm"
              >
                {{ tenant.organizationType }}
              </UBadge>
              <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
            </NuxtLink>
          </div>
        </section>

        <section>
          <div class="lm-bar">
            <h2>{{ t('luduManagement.servicesTitle') }}</h2>
            <UButton variant="link" trailing-icon="i-lucide-arrow-right" to="/admin/ludu-management/services">
              {{ t('luduManagement.viewAllServices') }}
            </UButton>
          </div>

          <div v-if="loading && services.length === 0" class="space-y-2">
            <USkeleton class="h-16 w-full rounded-lg" />
            <USkeleton class="h-16 w-full rounded-lg" />
          </div>

          <p v-else-if="services.length === 0" class="lm-box lm-note">
            {{ t('luduManagement.emptyServices') }}
          </p>

          <div v-else>
            <NuxtLink v-for="svc in services" :key="svc.serviceId" to="/admin/ludu-management/services" class="lm-row">
              <span class="lm-icon">
                <UIcon :name="getLuduServiceIcon(svc.serviceKey)" class="size-4" />
              </span>
              <div class="lm-row-main">
                <strong class="truncate">{{ svc.displayName }}</strong>
                <span class="lm-note font-mono text-xs">{{ svc.baseUrl }}</span>
              </div>
              <UBadge :color="svc.isHealthy ? 'success' : 'warning'" variant="subtle" size="sm">
                v{{ svc.version }}
              </UBadge>
              <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-muted" />
            </NuxtLink>
          </div>
        </section>
      </div>
    </template>
  </LuduWorkspace>
</template>
