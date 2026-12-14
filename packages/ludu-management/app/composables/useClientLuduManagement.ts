import type {
  LuduApiKeyMetadataDto,
  LuduApplicationDto,
  LuduClientServiceCapabilityDto,
  LuduClientTenantStatusDto,
  LuduIssuedApiKeyDto,
  LuduTenantDto
} from '../../shared/types'

const apiFetch = $fetch as <T>(url: string, opts?: Record<string, unknown>) => Promise<T>

export function useClientLuduManagement() {
  const { t, locale } = useI18n()
  const config = useRuntimeConfig()
  const toast = useToast()

  const isEnabled = computed(() =>
    Boolean((config.public as { luduManagement?: { enabled?: boolean } }).luduManagement?.enabled)
  )

  const linked = ref(false)
  const canManage = ref(false)
  const tenant = ref<LuduTenantDto | null>(null)
  const applications = ref<LuduApplicationDto[]>([])
  const services = ref<LuduClientServiceCapabilityDto[]>([])
  const keys = ref<LuduApiKeyMetadataDto[]>([])
  const errorMessage = ref<string | null>(null)

  const activeKeyCount = computed(() => keys.value.filter((k) => !k.isRevoked).length)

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

  async function loadApplications() {
    const res = await apiFetch<{ applications: LuduApplicationDto[] }>('/api/ludu-management/me/applications')
    applications.value = res.applications
  }

  async function loadKeys() {
    const res = await apiFetch<{ keys: LuduApiKeyMetadataDto[] }>('/api/ludu-management/me/credentials')
    keys.value = res.keys
  }

  async function loadClientState(page: 'applications' | 'credentials') {
    if (!isEnabled.value) {
      linked.value = false
      canManage.value = false
      tenant.value = null
      return
    }

    errorMessage.value = null
    try {
      const status = await apiFetch<LuduClientTenantStatusDto>('/api/ludu-management/me/tenant')
      linked.value = Boolean(status.enabled && status.linked && status.tenant)
      canManage.value = Boolean(status.canManage)
      tenant.value = status.tenant

      if (!linked.value) {
        applications.value = []
        services.value = []
        keys.value = []
        return
      }

      if (page === 'applications') {
        await loadApplications()
        return
      }

      const [appRes, keyRes, capRes] = await Promise.all([
        apiFetch<{ applications: LuduApplicationDto[] }>('/api/ludu-management/me/applications'),
        apiFetch<{ keys: LuduApiKeyMetadataDto[] }>('/api/ludu-management/me/credentials'),
        apiFetch<{ services: LuduClientServiceCapabilityDto[] }>('/api/ludu-management/me/capabilities')
      ])
      applications.value = appRes.applications
      keys.value = keyRes.keys
      services.value = capRes.services
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : String(err)
    }
  }

  async function upsertApplication(payload: {
    appKey: string
    name: string
    environment: 'production' | 'staging' | 'development'
    isActive: boolean
  }): Promise<LuduApplicationDto> {
    const saved = await apiFetch<LuduApplicationDto>('/api/ludu-management/me/applications', {
      method: 'POST',
      body: payload
    })
    await loadApplications()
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
    const issued = await apiFetch<LuduIssuedApiKeyDto>('/api/ludu-management/me/credentials', {
      method: 'POST',
      body: {
        serviceKey: payload.serviceKey,
        applicationId: payload.applicationId,
        credentialSetName: payload.credentialSetName,
        scopes: payload.scopes,
        rotate: payload.rotate
      }
    })
    await loadKeys()
    toast.add({
      title: payload.rotate ? t('luduManagement.keyRotatedToast') : t('luduManagement.keyCreatedToast'),
      color: 'success',
      icon: 'i-lucide-key-round'
    })
    return issued
  }

  async function revokeKey(keyId: string) {
    errorMessage.value = null
    try {
      await apiFetch(`/api/ludu-management/me/credentials/${encodeURIComponent(keyId)}/revoke`, {
        method: 'POST',
        body: {}
      })
      await loadKeys()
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
    linked,
    canManage,
    tenant,
    applications,
    services,
    keys,
    errorMessage,
    activeKeyCount,
    formatDateTime,
    loadClientState,
    upsertApplication,
    createOrRotateKey,
    revokeKey
  }
}
