import type {
  LuduApiKeyMetadataDto,
  LuduApplicationDto,
  LuduIssuedApiKeyDto,
  LuduServiceDto,
  LuduTenantDto
} from '../../shared/types'

const apiFetch = $fetch as <T>(url: string, opts?: Record<string, unknown>) => Promise<T>

export function getLuduServiceIcon(serviceKey: string): string {
  switch (serviceKey.toLowerCase()) {
    case '*':
    case 'multi':
      return 'i-lucide-layers'
    case 'analytics':
      return 'i-lucide-bar-chart-3'
    case 'diagnostics':
      return 'i-lucide-activity'
    case 'push':
      return 'i-lucide-bell-ring'
    case 'workflows':
      return 'i-lucide-workflow'
    default:
      return 'i-lucide-server'
  }
}

export function getDefaultScopesForService(serviceKey: string, services: LuduServiceDto[]): string {
  const matched = services.find((svc) => svc.serviceKey.toLowerCase() === serviceKey.toLowerCase())
  if (matched && matched.capabilities.length > 0) {
    return matched.capabilities.join(', ')
  }
  const key = serviceKey.trim().toLowerCase() || 'push'
  return `${key}:ingest, ${key}:read`
}

export function useLuduManagement() {
  const { t, locale } = useI18n()
  const config = useRuntimeConfig()
  const toast = useToast()

  const isEnabled = computed(() =>
    Boolean((config.public as { luduManagement?: { enabled?: boolean } }).luduManagement?.enabled)
  )

  const tenants = ref<LuduTenantDto[]>([])
  const applications = ref<LuduApplicationDto[]>([])
  const services = ref<LuduServiceDto[]>([])
  const keys = ref<LuduApiKeyMetadataDto[]>([])
  const selectedTenantId = ref<string>('')
  const loading = ref(false)
  const hasLoaded = ref(false)
  const keysLoading = ref(false)
  const applicationsLoading = ref(false)
  const syncing = ref(false)
  const errorMessage = ref<string | null>(null)

  const selectedTenant = computed(
    () => tenants.value.find((tenant) => tenant.tenantId === selectedTenantId.value) ?? null
  )

  const activeKeyCount = computed(() => keys.value.filter((k) => !k.isRevoked).length)
  const healthyServiceCount = computed(() => services.value.filter((s) => s.isHealthy).length)

  function formatDateTime(value?: string | null): string {
    if (!value) {
      return '—'
    }
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) {
      return '—'
    }
    return new Intl.DateTimeFormat(locale.value, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(parsed)
  }

  async function copyToClipboard(text: string, label?: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({
        title: label || t('luduManagement.copied'),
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

  async function loadApplications(tenantId: string) {
    selectedTenantId.value = tenantId
    if (!tenantId) {
      applications.value = []
      return
    }
    applicationsLoading.value = true
    errorMessage.value = null
    try {
      const res = await apiFetch<{ applications: LuduApplicationDto[] }>('/api/ludu-management/applications', {
        query: { tenantId }
      })
      applications.value = res.applications
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : String(err)
    } finally {
      applicationsLoading.value = false
    }
  }

  async function loadKeys(tenantId: string) {
    selectedTenantId.value = tenantId
    if (!tenantId) {
      keys.value = []
      return
    }
    keysLoading.value = true
    errorMessage.value = null
    try {
      const res = await apiFetch<{ keys: LuduApiKeyMetadataDto[] }>('/api/ludu-management/credentials', {
        query: { tenantId }
      })
      keys.value = res.keys
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : String(err)
    } finally {
      keysLoading.value = false
    }
  }

  async function loadTenantResources(tenantId: string) {
    selectedTenantId.value = tenantId
    if (!tenantId) {
      keys.value = []
      applications.value = []
      return
    }
    await Promise.all([loadApplications(tenantId), loadKeys(tenantId)])
  }

  async function loadPage(page: 'overview' | 'services' | 'applications' | 'credentials', preferredTenantId?: string) {
    if (!isEnabled.value) {
      return
    }

    loading.value = true
    errorMessage.value = null
    try {
      const [tenantRes, serviceRes] = await Promise.all([
        page === 'services' ? undefined : apiFetch<{ tenants: LuduTenantDto[] }>('/api/ludu-management/tenants'),
        page === 'applications' ? undefined : apiFetch<{ services: LuduServiceDto[] }>('/api/ludu-management/services')
      ])
      tenants.value = tenantRes?.tenants ?? []
      services.value = serviceRes?.services ?? []

      if (page === 'applications' || page === 'credentials') {
        const tenant = tenants.value.find((item) => item.tenantId === preferredTenantId) ?? tenants.value[0]
        const tenantId = tenant?.tenantId ?? ''
        if (page === 'applications') {
          await loadApplications(tenantId)
        } else {
          await loadTenantResources(tenantId)
        }
      }
      hasLoaded.value = true
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : String(err)
    } finally {
      loading.value = false
    }
  }

  async function syncPortalOrganizations() {
    syncing.value = true
    errorMessage.value = null
    try {
      const res = await apiFetch<{ synced: number }>('/api/ludu-management/tenants/sync', { method: 'POST' })
      toast.add({
        title: t('luduManagement.syncSuccess', { count: res.synced }),
        color: 'success',
        icon: 'i-lucide-check-circle-2'
      })
      await loadPage('overview')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      errorMessage.value = message
      toast.add({
        title: t('luduManagement.syncFailed'),
        description: message,
        color: 'error'
      })
    } finally {
      syncing.value = false
    }
  }

  async function upsertApplication(payload: {
    tenantId: string
    appKey: string
    name: string
    environment: 'production' | 'staging' | 'development'
    isActive: boolean
  }): Promise<LuduApplicationDto> {
    const saved = await apiFetch<LuduApplicationDto>('/api/ludu-management/applications', {
      method: 'POST',
      body: payload
    })
    await loadApplications(payload.tenantId)
    toast.add({
      title: t('luduManagement.applicationSavedToast'),
      color: 'success',
      icon: 'i-lucide-globe'
    })
    return saved
  }

  async function createOrRotateKey(payload: {
    tenantId: string
    serviceKey: string
    applicationId?: string
    credentialSetName?: string
    scopes: string[]
    rotate: boolean
  }): Promise<LuduIssuedApiKeyDto> {
    const issued = await apiFetch<LuduIssuedApiKeyDto>('/api/ludu-management/credentials', {
      method: 'POST',
      body: payload
    })
    await loadKeys(payload.tenantId)
    toast.add({
      title: payload.rotate ? t('luduManagement.keyRotatedToast') : t('luduManagement.keyCreatedToast'),
      color: 'success',
      icon: 'i-lucide-key-round'
    })
    return issued
  }

  async function revokeKey(tenantId: string, keyId: string) {
    errorMessage.value = null
    try {
      await apiFetch(`/api/ludu-management/credentials/${encodeURIComponent(keyId)}/revoke`, {
        method: 'POST',
        body: { tenantId }
      })
      await loadKeys(tenantId)
      toast.add({
        title: t('luduManagement.keyRevokedToast'),
        color: 'success',
        icon: 'i-lucide-shield-off'
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      errorMessage.value = message
      toast.add({
        title: t('luduManagement.revokeFailed'),
        description: message,
        color: 'error'
      })
    }
  }

  return {
    isEnabled,
    tenants,
    applications,
    services,
    keys,
    selectedTenantId,
    selectedTenant,
    loading,
    hasLoaded,
    keysLoading,
    applicationsLoading,
    syncing,
    errorMessage,
    activeKeyCount,
    healthyServiceCount,
    formatDateTime,
    copyToClipboard,
    loadApplications,
    loadKeys,
    loadTenantResources,
    loadPage,
    syncPortalOrganizations,
    upsertApplication,
    createOrRotateKey,
    revokeKey
  }
}
