<script setup lang="ts">
import { broadcastSchema, type BroadcastInput } from '../../../../shared/validation'

const { t, locale } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('broadcasts')
const { data: options } = await useAsyncData('marketing:options', api.options)
const { data: sender } = await useAsyncData('marketing:sender', api.settings)
const state = reactive<BroadcastInput>({
  name: '',
  segmentId: '',
  copy: { en: { subject: '', body: '' }, nl: { subject: '', body: '' } }
})
const editing = ref(false)
const previewOpen = ref(false)
const preview = ref<{ message: BroadcastInput; count: number; requestId: string }>()
const busy = ref(false)
const failure = ref('')
async function review(message: BroadcastInput) {
  busy.value = true
  failure.value = ''
  try {
    const { count } = await api.previewBroadcast(message)
    preview.value = { message, count, requestId: crypto.randomUUID() }
    previewOpen.value = true
  } catch {
    failure.value = t('marketing.loadFailed')
  } finally {
    busy.value = false
  }
}
async function queue() {
  const draft = preview.value
  if (!draft) {
    return
  }
  busy.value = true
  failure.value = ''
  try {
    await api.sendBroadcast({ ...draft.message, requestId: draft.requestId, expectedCount: draft.count })
    previewOpen.value = false
    editing.value = false
    Object.assign(state, {
      name: '',
      segmentId: '',
      copy: { en: { subject: '', body: '' }, nl: { subject: '', body: '' } }
    })
    await refresh()
  } catch (cause) {
    if ((cause as { statusCode?: number }).statusCode === 409) {
      previewOpen.value = false
      failure.value = t('marketing.previewAgain')
    } else {
      failure.value = t('marketing.saveFailed')
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.broadcasts')"
    icon="i-lucide-send"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.broadcasts.title')"
    :empty-description="t('marketing.emptyStates.broadcasts.description')"
    :first-create-label="t('marketing.emptyStates.broadcasts.action')"
    :create-label="t('marketing.newBroadcast')"
    :editing="editing"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    :action-error="previewOpen ? undefined : failure"
    @page="setPage"
    @create="editing = true"
  >
    <UCard v-if="editing">
      <MarketingAlert v-if="!sender?.configured" class="mb-3" color="warning" :title="t('marketing.senderRequired')">
        <template #actions>
          <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/settings">
            {{ t('marketing.settings') }}
          </UButton>
        </template>
      </MarketingAlert>
      <UForm :schema="broadcastSchema" :state="state" novalidate class="space-y-4" @submit="review($event.data)">
        <div class="grid gap-3 sm:grid-cols-2">
          <UFormField name="name" :label="t('marketing.name')" required
            ><UInput v-model="state.name" class="w-full"
          /></UFormField>
          <UFormField name="segmentId" :label="t('marketing.segment')" required>
            <USelect
              v-model="state.segmentId"
              :items="(options?.segments ?? []).map((item) => ({ value: item.id, label: item.name }))"
              :placeholder="t('marketing.choose')"
              class="w-full"
            />
          </UFormField>
        </div>
        <MarketingEmailFields v-model="state.copy" field="copy" />
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="outline" :disabled="busy" @click="editing = false">{{
            t('marketing.cancel')
          }}</UButton>
          <UButton type="submit" :loading="busy">{{ t('marketing.preview') }}</UButton>
        </div>
      </UForm>
    </UCard>
    <UCard v-for="message in data?.items" :key="message.id">
      <h2 class="font-semibold">{{ message.name }}</h2>
      <p class="text-sm text-muted">
        {{ message.segment }} · {{ t('marketing.recipientCount', message.recipients) }} ·
        {{ new Date(message.createdAt).toLocaleDateString(locale) }}
      </p>
    </UCard>
    <UModal v-if="previewOpen" v-model:open="previewOpen" :title="t('marketing.preview')" :dismissible="!busy">
      <template #body>
        <div v-if="preview" class="space-y-4">
          <p class="font-semibold">{{ t('marketing.recipientCount', preview.count) }}</p>
          <MarketingAlert v-if="failure" color="error" :title="failure" />
          <div v-for="language in ['en', 'nl'] as const" :key="language">
            <div v-if="preview.message.copy[language].subject" class="space-y-1">
              <p class="text-sm text-muted">{{ t(`marketing.language.${language}`) }}</p>
              <p class="font-semibold">{{ preview.message.copy[language].subject }}</p>
              <p class="whitespace-pre-wrap break-words">{{ preview.message.copy[language].body }}</p>
            </div>
          </div>
        </div>
      </template>
      <template #footer>
        <UButton color="neutral" variant="outline" :disabled="busy" @click="previewOpen = false">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton :loading="busy" :disabled="!preview?.count || !sender?.configured" @click="queue">{{
          t('marketing.send')
        }}</UButton>
      </template>
    </UModal>
  </MarketingList>
</template>
