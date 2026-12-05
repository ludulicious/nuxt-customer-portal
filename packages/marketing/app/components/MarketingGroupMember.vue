<script setup lang="ts">
import { z } from 'zod'

const props = defineProps<{ groupId: string }>(),
  emit = defineEmits<{ changed: [] }>()
const { t } = useI18n(),
  api = useMarketing(),
  search = ref(''),
  filter = ref(''),
  state = reactive({ contactId: '' }),
  busy = ref(false),
  failure = ref(''),
  success = ref(false)
watchDebounced(
  search,
  (v) => {
    filter.value = v.trim()
  },
  { debounce: 200 }
)
const { data, error, pending, refresh } = await useAsyncData(
  'marketing:group-members:' + props.groupId,
  () => api.list('contacts', { page: 1, search: filter.value }),
  { watch: [filter] }
)
const options = computed(() =>
  (data.value?.items ?? [])
    .filter((c) => !c.isSelf && !c.segments.includes(props.groupId))
    .map((c) => ({ value: c.id, label: c.name ? c.name + ' · ' + c.email : c.email }))
)
async function add() {
  busy.value = true
  failure.value = ''
  success.value = false
  try {
    await $fetch<unknown, string>('/api/marketing/admin/segments/' + props.groupId + '/membership', {
      method: 'POST',
      body: { contactId: state.contactId, add: true }
    })
    state.contactId = ''
    success.value = true
    await refresh()
    emit('changed')
  } catch {
    failure.value = t('marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UForm
    novalidate
    :schema="z.object({ contactId: z.uuid() })"
    :state="state"
    class="mt-4 border-t border-default pt-4"
    @submit="add"
    ><p class="mb-3 text-sm text-muted">{{ t('marketing.studio.memberHelp') }}</p>
    <UFormField name="contactId" :label="t('marketing.studio.addMember')"
      ><div class="flex flex-wrap gap-2">
        <USelectMenu
          v-model="state.contactId"
          v-model:search-term="search"
          :items="options"
          ignore-filter
          value-key="value"
          :loading="pending"
          class="min-w-52"
          :placeholder="t('marketing.studio.findContact')"
        /><UButton type="submit" :loading="busy" icon="i-lucide-user-plus">{{
          t('marketing.studio.addMember')
        }}</UButton>
      </div></UFormField
    >
    <p v-if="success" role="status" class="mt-2 text-sm text-success">{{ t('marketing.studio.memberAdded') }}</p>
    <MarketingAlert v-if="error || failure" class="mt-2" color="error" :title="failure || t('marketing.loadFailed')"
  /></UForm>
</template>
