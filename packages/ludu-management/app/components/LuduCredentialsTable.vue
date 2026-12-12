<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { LuduApiKeyMetadataDto } from '../../shared/types'
import { getLuduServiceIcon } from '../composables/useLuduManagement'

interface Props {
  keys: LuduApiKeyMetadataDto[]
  loading?: boolean
  readonly?: boolean
  formatDate: (value?: string | null) => string
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  readonly: false
})

const emit = defineEmits<{
  revoke: [keyId: string]
  create: []
}>()

const { t } = useI18n()
const showRevokeModal = ref(false)
const pendingRevokeKey = ref<LuduApiKeyMetadataDto | null>(null)

const columns = computed<TableColumn<LuduApiKeyMetadataDto>[]>(() => [
  { accessorKey: 'keyPrefix', header: t('luduManagement.columns.key') },
  { accessorKey: 'serviceKey', header: t('luduManagement.columns.service') },
  { accessorKey: 'scopes', header: t('luduManagement.columns.scopes') },
  { accessorKey: 'activeSlot', header: t('luduManagement.columns.slot') },
  { accessorKey: 'createdAtUtc', header: t('luduManagement.columns.created') },
  { accessorKey: 'isRevoked', header: t('luduManagement.columns.status') },
  { accessorKey: 'actions', header: '' }
])

function promptRevoke(row: LuduApiKeyMetadataDto) {
  pendingRevokeKey.value = row
  showRevokeModal.value = true
}

function confirmRevoke() {
  if (!pendingRevokeKey.value) {
    return
  }
  emit('revoke', pendingRevokeKey.value.keyId)
  pendingRevokeKey.value = null
}
</script>

<template>
  <div>
    <UEmpty
      v-if="!loading && props.keys.length === 0"
      icon="i-lucide-key-round"
      :title="t('luduManagement.emptyKeysTitle')"
      :description="t('luduManagement.emptyKeys')"
      color="neutral"
      variant="naked"
    >
      <template v-if="!props.readonly" #actions>
        <UButton icon="i-lucide-plus" size="sm" @click="emit('create')">
          {{ t('luduManagement.createKey') }}
        </UButton>
      </template>
    </UEmpty>

    <UTable v-else :data="props.keys" :columns="columns" :loading="loading">
      <template #keyPrefix-cell="{ row }">
        <div class="min-w-0">
          <p class="font-mono text-sm font-medium text-highlighted">{{ row.original.keyPrefix }}…</p>
          <p v-if="row.original.applicationId" class="text-xs text-muted">
            {{ row.original.applicationId }}
          </p>
        </div>
      </template>

      <template #serviceKey-cell="{ row }">
        <div class="flex items-center gap-2">
          <UIcon :name="getLuduServiceIcon(row.original.serviceKey)" class="size-4 shrink-0 text-primary" />
          <UBadge v-if="row.original.serviceKey === '*'" color="primary" variant="subtle" size="sm">
            {{ t('luduManagement.multiService') }}
          </UBadge>
          <span v-else class="font-medium capitalize text-highlighted">{{ row.original.serviceKey }}</span>
        </div>
      </template>

      <template #scopes-cell="{ row }">
        <div class="flex flex-wrap gap-1">
          <UBadge v-for="scope in row.original.scopes" :key="scope" color="neutral" variant="subtle" size="sm">
            {{ scope }}
          </UBadge>
        </div>
      </template>

      <template #activeSlot-cell="{ row }">
        <UBadge v-if="!row.original.isRevoked && row.original.activeSlot" color="info" variant="subtle" size="sm">
          {{ t('luduManagement.activeSlot', { slot: row.original.activeSlot }) }}
        </UBadge>
        <span v-else class="text-xs text-muted">—</span>
      </template>

      <template #createdAtUtc-cell="{ row }">
        <span class="text-sm text-muted">{{ formatDate(row.original.createdAtUtc) }}</span>
      </template>

      <template #isRevoked-cell="{ row }">
        <UBadge :color="row.original.isRevoked ? 'error' : 'success'" variant="subtle" size="sm">
          {{ row.original.isRevoked ? t('luduManagement.statusRevoked') : t('luduManagement.statusActive') }}
        </UBadge>
      </template>

      <template #actions-cell="{ row }">
        <div class="flex justify-end">
          <UButton
            v-if="!props.readonly && !row.original.isRevoked"
            size="xs"
            color="error"
            variant="ghost"
            icon="i-lucide-trash-2"
            @click="promptRevoke(row.original)"
          >
            {{ t('luduManagement.revokeKey') }}
          </UButton>
        </div>
      </template>
    </UTable>

    <ConfirmationModal
      v-model:open="showRevokeModal"
      title="luduManagement.revokeConfirmTitle"
      message="luduManagement.revokeConfirmMessage"
      :message-params="{ prefix: pendingRevokeKey?.keyPrefix ?? '' }"
      confirm-text="luduManagement.revokeKey"
      confirm-color="error"
      @confirm="confirmRevoke"
    />
  </div>
</template>
