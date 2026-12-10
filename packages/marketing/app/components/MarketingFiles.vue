<script setup lang="ts">
import { uploadPortalFile } from '@nuxt-customer-portal/products/app/composables/useProducts'
import { fileSelectionSchema, type DownloadFile, type DownloadLink } from '../../shared/workspace'
import { z } from 'zod'

const props = defineProps<{ ids?: string[]; disabled?: boolean }>()
const emit = defineEmits<{ select: [files: DownloadFile[]]; insert: [markdown: string] }>()
const { t } = useI18n(),
  open = ref(false),
  busy = ref(false),
  uploading = ref(false),
  failure = ref(''),
  search = ref('')
const state = reactive({ ids: [] as string[] }),
  schema = computed(() => z.object({ ids: props.ids === undefined ? fileSelectionSchema : z.array(z.uuid()).max(100) }))
const { activeOrganizationId } = usePortalSession()
const { data, error, refresh } = await useAsyncData(
  'marketing:files:' + activeOrganizationId.value,
  () => $fetch<DownloadFile[], string>('/api/marketing/admin/files'),
  { immediate: false }
)
const filtered = computed(() =>
  (data.value ?? []).filter((f) => f.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()))
)
async function show() {
  failure.value = ''
  search.value = ''
  state.ids = [...(props.ids ?? [])]
  open.value = true
  await refresh()
  if (!error.value && data.value) {
    const available = new Set(data.value.map((f) => f.id))
    state.ids = state.ids.filter((id) => available.has(id))
  }
}
async function upload(file: File) {
  try {
    const id = await uploadPortalFile('/api/marketing/admin/uploads', file, 'private')
    await refresh()
    state.ids.push(id)
  } catch {
    failure.value = t('marketing.studio.uploadFailed')
  }
}
function toggleFile(id: string, checked: boolean) {
  state.ids = checked ? [...new Set([...state.ids, id])] : state.ids.filter((selected) => selected !== id)
}
async function choose() {
  busy.value = true
  failure.value = ''
  try {
    const files = state.ids.map((id) => data.value?.find((f) => f.id === id)).filter((f): f is DownloadFile => !!f)
    if (files.length !== state.ids.length) {
      throw Error()
    }
    if (props.ids === undefined) {
      const links = await $fetch<DownloadLink[], string>('/api/marketing/admin/file-links', {
        method: 'POST',
        body: state.ids
      })
      emit(
        'insert',
        links
          .map((f) => '[' + f.name.replace(/[\\`*_[\]<>]/g, '\\$&').replace(/[\r\n]/g, ' ') + '](' + f.url + ')')
          .join('\n\n')
      )
    }
    emit('select', files)
    open.value = false
  } catch {
    failure.value = t('marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UButton
    type="button"
    color="neutral"
    variant="outline"
    icon="i-lucide-paperclip"
    :disabled="disabled"
    @click="show"
    >{{ t('marketing.studio.chooseFiles') }}</UButton
  >
  <UModal v-if="open" v-model:open="open" :title="t('marketing.studio.chooseFiles')"
    ><template #body
      ><UForm novalidate :schema="schema" :state="state" class="space-y-4" @submit="choose"
        ><UInput
          v-model="search"
          icon="i-lucide-search"
          :aria-label="t('marketing.studio.findFile')"
          :placeholder="t('marketing.studio.findFile')"
          class="w-full"
        />
        <UFormField name="ids" :label="t('marketing.studio.library')"
          ><div class="max-h-60 overflow-y-auto">
            <UCheckbox
              v-for="f in filtered"
              :id="'marketing-file-' + f.id"
              :key="f.id"
              :model-value="state.ids.includes(f.id)"
              :aria-label="f.name"
              :value="f.id"
              :label="f.name"
              class="border-b border-default py-2"
              @update:model-value="toggleFile(f.id, $event === true)"
            />
            <p v-if="!filtered.length" class="text-sm text-muted">{{ t('marketing.studio.noFiles') }}</p>
          </div></UFormField
        >
        <ProductsPurchasedFileUpload :upload="upload" :disabled="busy" @update:uploading="uploading = $event" />
        <MarketingAlert v-if="error || failure" color="error" :title="failure || t('marketing.loadFailed')" /><UButton
          type="submit"
          :disabled="uploading || (ids === undefined && !state.ids.length)"
          :loading="busy"
          icon="i-lucide-check"
          >{{ t('marketing.studio.useFiles', { n: state.ids.length }) }}</UButton
        ></UForm
      ></template
    ></UModal
  >
</template>
