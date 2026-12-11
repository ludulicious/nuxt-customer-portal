import type { LuduApiKeyMetadataDto, LuduIssuedApiKeyDto, LuduServiceDto, LuduTenantDto } from '../../shared/types'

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
  const services = ref<LuduServiceDto[]>([])
  const keys = ref<LuduApiKeyMetadataDto[]>([])
  const selectedTenantId = ref<string>('')
  const loading = ref(false)
  const keysLoading = ref(false)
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

  async function loadOverview(preferredTenantId?: string) {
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

      if (preferredTenantId && tenants.value.some((item) => item.tenantId === preferredTenantId)) {
        selectedTenantId.value = preferredTenantId
      } else if (
        (!selectedTenantId.value || !tenants.value.some((item) => item.tenantId === selectedTenantId.value)) &&
        tenants.value.length > 0
      ) {
        selectedTenantId.value = tenants.value[0]!.tenantId
      }

      if (selectedTenantId.value) {
        await loadKeys(selectedTenantId.value)
      } else {
        keys.value = []
      }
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
      await loadOverview()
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
    services,
    keys,
    selectedTenantId,
    selectedTenant,
    loading,
    keysLoading,
    syncing,
    errorMessage,
    activeKeyCount,
    healthyServiceCount,
    formatDateTime,
    copyToClipboard,
    loadKeys,
    loadOverview,
    syncPortalOrganizations,
    createOrRotateKey,
    revokeKey
  }
}
