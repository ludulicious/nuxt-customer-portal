<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { broadcastSchema, type BroadcastInput } from '../../shared/validation'
import type { BroadcastPreview, Locale } from '../../shared/types'

const emit = defineEmits<{ cancel: []; queued: [id: string] }>()
const { t, locale } = useI18n()
const api = useMarketing()
const { data: options } = await useAsyncData('marketing:options', api.options)
const { data: emails, error: emailError } = await useAsyncData('marketing:email-options', api.emailOptions)
const { data: sender } = await useAsyncData('marketing:sender', api.settings)
const state = reactive<BroadcastInput>({
  name: '',
  segmentId: '',
  purposeId: '',
  emailId: ''
})
const emailOptions = computed(() =>
  (emails.value ?? [])
    .filter((email) => email.kind === 'marketing')
    .map((email) => ({ value: email.id, label: email.name }))
)
const schema = useProductFormSchema(broadcastSchema, (issue) =>
  issue.path.at(-1) === 'emailId'
    ? t('marketing.chooseEmailRequired')
    : issue.path.at(-1) === 'purposeId'
      ? t('marketing.choosePurposeRequired')
      : undefined
)
const previewOpen = ref(false)
const preview = ref<{ message: BroadcastInput; result: BroadcastPreview; requestId: string }>()
const preferredLanguage = computed<Locale>(() => (locale.value === 'nl' ? 'nl' : 'en'))
const previewLanguage = ref(preferredLanguage.value)
const previewLanguages = computed(() =>
  portalLanguages.filter(({ value }) => value === preferredLanguage.value || preview.value?.result.messages[value])
)
const previewMessage = computed(() => preview.value?.result.messages[previewLanguage.value])
const busy = ref(false)
const failure = ref('')
async function review(message: BroadcastInput) {
  busy.value = true
  failure.value = ''
  try {
    const result = await api.previewBroadcast(message)
    preview.value = { message, result, requestId: crypto.randomUUID() }
    previewLanguage.value = preferredLanguage.value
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
    const result = await api.sendBroadcast({
      ...draft.message,
      requestId: draft.requestId,
      expectedCount: draft.result.count,
      expectedEmailRevision: draft.result.emailRevision
    })
    previewOpen.value = false
    emit('queued', result.id)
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
  <UCard>
    <MarketingAlert
      v-if="emailError || (!previewOpen && failure)"
      class="mb-3"
      color="error"
      :title="failure || t('marketing.loadFailed')"
    />
    <MarketingAlert v-if="!sender?.configured" class="mb-3" color="warning" :title="t('marketing.senderRequired')">
      <template #actions>
        <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/settings">
          {{ t('marketing.settings') }}
        </UButton>
      </template>
    </MarketingAlert>
    <MarketingAlert
      v-if="!emailOptions.length && !emailError"
      class="mb-3"
      color="warning"
      :title="t('marketing.emailRequired')"
    >
      <template #actions>
        <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/templates">{{
          t('marketing.letters.templates')
        }}</UButton>
      </template>
    </MarketingAlert>
    <UForm :schema="schema" :state="state" novalidate class="space-y-4" @submit="review($event.data)">
      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField name="name" :label="t('marketing.name')" required
          ><UInput v-model="state.name" class="w-full"
        /></UFormField>
        <UFormField name="segmentId" :label="t('marketing.segment')" required>
          <USelect
            :model-value="state.segmentId ?? undefined"
            :items="(options?.segments ?? []).map((item) => ({ value: item.id, label: item.name }))"
            :placeholder="t('marketing.choose')"
            class="w-full"
            @update:model-value="state.segmentId = $event ?? null"
          />
        </UFormField>
      </div>
      <UFormField
        name="purposeId"
        :label="t('marketing.purpose')"
        :description="t('marketing.broadcastPurposeHelp')"
        required
      >
        <USelectMenu
          v-model="state.purposeId"
          :items="(options?.purposes ?? []).map((item) => ({ value: item.id, label: item.name }))"
          value-key="value"
          :placeholder="t('marketing.choosePurpose')"
          class="w-full"
        />
      </UFormField>
      <UFormField name="emailId" :label="t('marketing.emailDefinition')" required>
        <USelectMenu
          v-model="state.emailId"
          :items="emailOptions"
          value-key="value"
          :placeholder="t('marketing.chooseEmail')"
          :aria-label="t('marketing.emailDefinition')"
          :disabled="!emailOptions.length"
          class="w-full"
        />
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton type="submit" :loading="busy" :disabled="!emailOptions.length">{{ t('marketing.preview') }}</UButton>
      </div>
    </UForm>
  </UCard>
  <UModal v-if="previewOpen" v-model:open="previewOpen" :title="t('marketing.preview')" :dismissible="!busy">
    <template #body>
      <div v-if="preview" class="space-y-4">
        <p class="font-semibold">{{ t('marketing.recipientCount', preview.result.count) }}</p>
        <p class="text-sm text-muted">
          {{ options?.purposes.find((purpose) => purpose.id === preview?.message.purposeId)?.name }}
        </p>
        <p class="text-sm text-muted">{{ t('marketing.previewSample') }}</p>
        <MarketingAlert v-if="failure" color="error" :title="failure" />
        <UTabs
          v-model="previewLanguage"
          :items="previewLanguages"
          :content="false"
          variant="link"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
        <MarketingEmailMessage v-if="previewMessage" :document-language="previewLanguage" :message="previewMessage" />
        <p v-else class="text-sm text-muted">{{ t('marketing.translationMissing') }}</p>
      </div>
    </template>
    <template #footer>
      <UButton color="neutral" variant="outline" :disabled="busy" @click="previewOpen = false">{{
        t('marketing.cancel')
      }}</UButton>
      <UButton :loading="busy" :disabled="!preview?.result.count || !sender?.configured" @click="queue">{{
        t('marketing.send')
      }}</UButton>
    </template>
  </UModal>
</template>
