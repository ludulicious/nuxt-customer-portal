<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { applyTemplateHtml } from '../../../../../shared/letter-design'
import {
  starterTemplateDefaults,
  templateVisualStyle,
  type MarketingTemplate
} from '../../../../../shared/email-templates'
import { z } from 'zod'
import { marketingEmailSchema } from '../../../../../shared/validation'
import { draftSchema, type MailingDraft, type MailingContent } from '../../../../../shared/workspace'
import type { BroadcastPreview, Locale } from '../../../../../shared/types'

definePageMeta({ key: (route) => route.path })
const api = useMarketing(),
  route = useRoute(),
  { t, locale } = useI18n()
const initialId = String(route.params.id)
const id = ref(initialId === 'new' ? '' : initialId)
const requestedTemplate = typeof route.query.template === 'string' ? route.query.template : ''
const { activeOrganizationId } = usePortalSession()
const { data: initial, error: loadError } = await useAsyncData(
  'marketing:draft:' + activeOrganizationId.value + ':' + initialId + ':' + requestedTemplate,
  async () =>
    initialId === 'new'
      ? { draft: null, templates: await api.templates('marketing') }
      : {
          draft: await $fetch<MailingDraft, string>('/api/marketing/admin/drafts/' + id.value),
          templates: [] as MarketingTemplate[]
        }
)
const [lists, settings] = await Promise.all([
  useAsyncData('marketing:options:' + activeOrganizationId.value, api.options),
  useAsyncData('marketing:sender:' + activeOrganizationId.value, api.settings)
])
const options = lists.data,
  sender = settings.data
const templates = computed(() => initial.value?.templates ?? [])
const preferredLanguage: Locale = locale.value === 'nl' ? 'nl' : 'en'
const templateLabel = (item: MarketingTemplate) =>
  item.builtInStarter ? starterTemplateDefaults[item.builtInStarter].name[preferredLanguage] : item.name
function templateCopy(item: MarketingTemplate) {
  const merged = applyTemplateHtml(structuredClone(toRaw(item.copy)), item.html, templateVisualStyle(item))
  return { en: merged.en, nl: merged.nl }
}
const initialTemplate = computed(() => {
  if (!templates.value.length) {
    return undefined
  }
  if (requestedTemplate) {
    return (
      templates.value.find((item) => item.id === requestedTemplate || item.defaultFor === requestedTemplate) ??
      templates.value.find((item) => item.defaultFor === 'newsletter') ??
      templates.value[0]
    )
  }
  return templates.value.find((item) => item.defaultFor === 'newsletter') ?? templates.value[0]
})
const state = reactive<MailingContent>(
  structuredClone(
    toRaw(
      initial.value?.draft?.content ?? {
        name: '',
        purposeId: null,
        segmentId: null,
        copy: initialTemplate.value
          ? templateCopy(initialTemplate.value)
          : { en: { subject: '', body: '' }, nl: { subject: '', body: '' } }
      }
    )
  )
)
const revision = ref(initial.value?.draft?.revision ?? 0)
const alternateLanguage = preferredLanguage === 'nl' ? 'en' : 'nl'
const step = ref(route.query.step === '2' && revision.value ? 2 : 1),
  lang = ref<Locale>(
    state.copy[preferredLanguage].subject || !state.copy[alternateLanguage].subject
      ? preferredLanguage
      : alternateLanguage
  )
const preview = shallowRef<BroadcastPreview>(),
  busy = ref(false),
  failure = ref(''),
  saved = ref(false)
const selectedTemplateId = ref(initialTemplate.value?.id ?? ''),
  form = useTemplateRef('form')
const schema = computed(() =>
  step.value === 1
    ? draftSchema.extend({ copy: marketingEmailSchema.shape.copy })
    : draftSchema.extend({ purposeId: z.uuid() })
)
const all = 'all'
const group = computed({
  get: () => state.segmentId ?? all,
  set: (v: string) => {
    state.segmentId = v === all ? null : v
  }
})
watch(
  state,
  () => {
    saved.value = false
    preview.value = undefined
  },
  { deep: true, flush: 'sync' }
)
function problem(e: unknown) {
  failure.value = t(
    (e as { statusCode?: number }).statusCode === 409 ? 'marketing.previewAgain' : 'marketing.saveFailed'
  )
}
async function persist() {
  id.value ||= crypto.randomUUID()
  const rec = await $fetch<MailingDraft, string>('/api/marketing/admin/drafts/' + id.value, {
    method: 'PUT',
    body: { content: state, revision: revision.value }
  })
  revision.value = rec.revision
  saved.value = true
}
async function store(next = false) {
  busy.value = true
  failure.value = ''
  try {
    if (!state.name.trim()) {
      state.name = (
        state.copy[lang.value].subject ||
        state.copy.nl.subject ||
        state.copy.en.subject ||
        t('marketing.studio.untitled')
      ).slice(0, 120)
    }
    await persist()
    if (initialId === 'new') {
      await navigateTo(
        { path: '/admin/marketing/mailings/' + id.value, query: next ? { step: '2' } : {} },
        { replace: true }
      )
      return
    }
    if (next) {
      step.value = 2
    }
  } catch (e) {
    problem(e)
  } finally {
    busy.value = false
  }
}
function audienceInput() {
  return { name: state.name, purposeId: state.purposeId!, segmentId: state.segmentId, draftId: id.value }
}
async function advance() {
  if (step.value === 1) {
    await store(true)
    return
  }
  busy.value = true
  failure.value = ''
  try {
    await persist()
    preview.value = await api.previewBroadcast(audienceInput())
    step.value = 3
  } catch (e) {
    problem(e)
  } finally {
    busy.value = false
  }
}
async function send() {
  if (!preview.value || busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  try {
    const sent = await api.sendBroadcast({
      ...audienceInput(),
      requestId: id.value,
      expectedCount: preview.value.count,
      expectedEmailRevision: preview.value.emailRevision
    })
    await navigateTo('/admin/marketing/broadcasts/' + sent.id)
  } catch (e) {
    step.value = 2
    preview.value = undefined
    problem(e)
  } finally {
    busy.value = false
  }
}
function applySelectedTemplate(templateId: string) {
  const found = templates.value.find((item) => item.id === templateId)
  if (!found) {
    return
  }
  const next = templateCopy(found)
  state.copy.en = next.en
  state.copy.nl = next.nl
  selectedTemplateId.value = found.id
}
</script>

<template>
  <MarketingWorkspace
    :title="t('marketing.studio.compose')"
    back="/admin/marketing/broadcasts"
    :back-label="t('marketing.broadcasts')"
  >
    <template #actions
      ><span v-if="saved" role="status" class="mk-note">{{ t('marketing.studio.saved') }}</span
      ><UButton variant="outline" icon="i-lucide-save" :disabled="busy || !!loadError || step === 3" @click="store()">{{
        t('marketing.studio.saveDraft')
      }}</UButton></template
    >
    <MarketingAlert
      v-if="loadError || lists.error.value || settings.error.value"
      color="error"
      :title="t('marketing.loadFailed')" />
    <template v-else
      ><ol class="mb-6 flex flex-wrap gap-2 border-b border-default pb-4">
        <li v-for="(key, i) in ['message', 'recipients', 'review']" :key="key">
          <UButton
            color="neutral"
            :variant="step === i + 1 ? 'soft' : 'ghost'"
            :disabled="i + 1 > step || busy"
            :aria-current="step === i + 1 ? 'step' : undefined"
            @click="step = i + 1"
            >{{ i + 1 }} · {{ t(`marketing.studio.${key}`) }}</UButton
          >
        </li>
      </ol>
      <MarketingAlert v-if="failure" color="error" class="mb-4" :title="failure" />
      <UForm v-if="step < 3" ref="form" novalidate :schema="schema" :state="state" @submit="advance">
        <div v-if="step === 1" class="mk-box space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2>{{ t('marketing.studio.message') }}</h2>
            <USelect
              v-if="initialId === 'new' && templates.length"
              :model-value="selectedTemplateId || undefined"
              :aria-label="t('marketing.templates.pickTemplate')"
              class="w-56 shrink-0"
              :items="templates.map((item) => ({ value: item.id, label: templateLabel(item) }))"
              @update:model-value="applySelectedTemplate(String($event))"
            />
          </div>
          <UTabs
            v-model="lang"
            :items="portalLanguages"
            :aria-label="t('marketing.studio.language')"
            variant="link"
            :content="false"
            :ui="{ list: 'justify-start', trigger: 'grow-0' }"
          />
          <MarketingLetterStudio
            :key="lang + selectedTemplateId"
            v-model="state.copy[lang]"
            :language="lang"
            :field-prefix="'copy.' + lang"
          />
          <USeparator />
          <UFormField name="name" :label="t('marketing.studio.internalName')"
            ><UInput v-model="state.name" :placeholder="state.copy[lang].subject" class="w-full"
          /></UFormField>
        </div>
        <div v-else class="mk-box max-w-2xl space-y-5">
          <h2>{{ t('marketing.studio.audienceTitle') }}</h2>
          <UFormField
            name="purposeId"
            :label="t('marketing.purpose')"
            :description="t('marketing.studio.permissionHelp')"
            required
            ><USelect
              :model-value="state.purposeId ?? undefined"
              :items="options?.purposes.map((p) => ({ label: p.name, value: p.id }))"
              :placeholder="t('marketing.choose')"
              class="w-full"
              @update:model-value="state.purposeId = $event ?? null"
          /></UFormField>
          <UFormField name="segmentId" :label="t('marketing.segment')"
            ><USelect
              v-model="group"
              :items="[
                { label: t('marketing.studio.allSubscribed'), value: all },
                ...(options?.segments ?? []).map((s) => ({ label: s.name, value: s.id }))
              ]"
              class="w-full"
          /></UFormField>
        </div>
        <div class="mt-5 flex justify-end" :class="step === 1 ? '' : 'max-w-2xl'">
          <UButton type="submit" :loading="busy" trailing-icon="i-lucide-arrow-right">{{
            t(step === 1 ? 'marketing.studio.toAudience' : 'marketing.studio.review')
          }}</UButton>
        </div></UForm
      >
      <div v-else-if="preview" class="mk-grid">
        <section class="mk-box space-y-4">
          <h2>{{ state.name }}</h2>
          <p>{{ sender?.name }} · {{ sender?.email }}</p>
          <p>
            <strong>{{ t('marketing.recipientCount', preview.count) }}</strong> ·
            {{ options?.purposes.find((p) => p.id === state.purposeId)?.name }}
          </p>
          <p class="mk-note">{{ t('marketing.studio.excluded', { n: preview.excluded }) }}</p>
          <p v-if="!sender?.configured" class="text-warning">{{ t('marketing.senderRequired') }}</p>
          <UButton
            icon="i-lucide-send"
            :disabled="!preview.count || !sender?.configured"
            :loading="busy"
            @click="send"
            >{{ t('marketing.studio.send', { n: preview.count }) }}</UButton
          >
        </section>
        <MarketingLetter
          :copy="state.copy[lang].subject ? state.copy[lang] : state.copy[lang === 'nl' ? 'en' : 'nl']"
          :language="state.copy[lang].subject ? lang : lang === 'nl' ? 'en' : 'nl'"
        />
      </div> </template
  ></MarketingWorkspace>
</template>
