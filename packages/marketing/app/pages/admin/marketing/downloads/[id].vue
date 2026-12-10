<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { publishedBadgeColor } from '../../../../../shared/badge-colors'
import { applyTemplateHtml, defaultTemplateFileIds } from '../../../../../shared/letter-design'
import {
  starterTemplateDefaults,
  templateVisualStyle,
  type MarketingTemplate
} from '../../../../../shared/email-templates'
import { guideSchema, type Guide, type GuideInput } from '../../../../../shared/workspace'
import type { PublicSignupForm, Locale } from '../../../../../shared/types'

const api = useMarketing(),
  route = useRoute(),
  { t, locale } = useI18n(),
  { activeOrganizationId } = usePortalSession()
const id = String(route.params.id),
  isNew = id === 'new'
const requestedTemplate = typeof route.query.template === 'string' ? route.query.template : ''
const { data, error, refresh } = await useAsyncData(
  'marketing:guide:' + activeOrganizationId.value + ':' + id + ':' + requestedTemplate,
  async () =>
    isNew
      ? { guide: null, templates: await api.templates('marketing') }
      : {
          guide: (await $fetch<Guide[], string>('/api/marketing/admin/guides')).find((g) => g.id === id) ?? null,
          templates: [] as MarketingTemplate[]
        }
)
const { data: files } = await useAsyncData('marketing:guide-files:' + activeOrganizationId.value, () =>
  $fetch<import('../../../../../shared/workspace').DownloadFile[], string>('/api/marketing/admin/files')
)
const { data: options, error: optionError } = await useAsyncData(
  'marketing:options:' + activeOrganizationId.value,
  api.options
)
const initial = data.value?.guide
const lang = ref<Locale>(locale.value === 'nl' ? 'nl' : 'en'),
  step = ref(0),
  editing = ref(isNew),
  busy = ref(false),
  failure = ref(''),
  copied = ref(false)
const templates = computed(() => data.value?.templates ?? [])
const templateLabel = (item: MarketingTemplate) =>
  item.builtInStarter ? starterTemplateDefaults[item.builtInStarter].name[lang.value] : item.name
const initialTemplate = computed(() => {
  if (!templates.value.length) {
    return undefined
  }
  if (requestedTemplate) {
    return (
      templates.value.find((item) => item.id === requestedTemplate || item.defaultFor === requestedTemplate) ??
      templates.value.find((item) => item.defaultFor === 'download') ??
      templates.value[0]
    )
  }
  return templates.value.find((item) => item.defaultFor === 'download') ?? templates.value[0]
})
const selectedTemplateId = ref(initialTemplate.value?.id ?? '')
const availableFileIds = new Set((files.value ?? []).map((f) => f.id))
const initialMessage = initialTemplate.value
  ? applyTemplateHtml(
      structuredClone(toRaw(initialTemplate.value.copy)),
      initialTemplate.value.html,
      templateVisualStyle(initialTemplate.value)
    )
  : undefined
const state = reactive<GuideInput>(
  structuredClone(
    toRaw(
      initial ?? {
        name: '',
        copy: { nl: { title: '', description: '' }, en: { title: '', description: '' } },
        fileIds: defaultTemplateFileIds(initialMessage, lang.value, availableFileIds),
        newsletterId: null,
        askPhone: false,
        published: false,
        message: {
          nl: initialMessage?.nl ?? {
            subject: 'Je download',
            body: '{{#if first_name}}Hoi {{first_name}},{{else}}Hoi,{{/if}}\n\nHier vind je de bestanden die je hebt aangevraagd.'
          },
          en: initialMessage?.en ?? {
            subject: 'Your download',
            body: '{{#if first_name}}Hi {{first_name}},{{else}}Hi,{{/if}}\n\nHere are the files you requested.'
          }
        }
      }
    )
  )
)
const selectedFiles = ref(state.fileIds.flatMap((id) => (files.value ?? []).filter((f) => f.id === id)))
function chooseFiles(next: typeof selectedFiles.value) {
  selectedFiles.value = next
  state.fileIds = next.map((file) => file.id)
}
function applySelectedTemplate(templateId: string) {
  const found = templates.value.find((item) => item.id === templateId)
  if (!found) {
    return
  }
  const merged = applyTemplateHtml(structuredClone(toRaw(found.copy)), found.html, templateVisualStyle(found))
  state.message.en = merged.en
  state.message.nl = merged.nl
  const nextIds = defaultTemplateFileIds(merged, lang.value, new Set((files.value ?? []).map((f) => f.id)))
  if (nextIds.length) {
    chooseFiles(nextIds.flatMap((fileId) => (files.value ?? []).filter((f) => f.id === fileId)))
  }
  selectedTemplateId.value = found.id
}

const topic = computed(() => options.value?.purposes.find((p) => p.id === state.newsletterId))
const label = computed(() => topic.value?.label[lang.value] || topic.value?.name || null)
const publicForm = computed<PublicSignupForm>(() => ({
  ...state.copy[lang.value],
  topic: label.value ?? '',
  locale: lang.value,
  languages: [lang.value],
  revision: 1,
  questions: [],
  guide: { askPhone: state.askPhone, newsletter: label.value, newsletterId: state.newsletterId }
}))
const selection = computed({
  get: () => state.newsletterId ?? 'none',
  set: (v: string) => {
    state.newsletterId = v === 'none' ? null : v
  }
})
async function save() {
  busy.value = true
  failure.value = ''
  try {
    const saved = await $fetch<{ id: string }, string>('/api/marketing/admin/guides' + (isNew ? '' : '/' + id), {
      method: isNew ? 'POST' : 'PUT',
      body: { ...state, revision: data.value?.guide?.revision }
    })
    if (isNew) {
      await navigateTo('/admin/marketing/downloads/' + saved.id, { replace: true })
      return
    }
    await refresh()
    editing.value = false
  } catch (e) {
    failure.value = t(
      (e as { statusCode?: number }).statusCode === 409 ? 'marketing.studio.changed' : 'marketing.saveFailed'
    )
  } finally {
    busy.value = false
  }
}
async function copyLink() {
  if (!data.value?.guide) {
    return
  }
  try {
    await navigator.clipboard.writeText(new URL('/marketing/signup/' + data.value.guide.slug, location.origin).href)
    copied.value = true
  } catch {
    failure.value = t('marketing.studio.copyFailed')
  }
}
</script>

<template>
  <MarketingWorkspace
    :title="state.name || t('marketing.studio.newGuide')"
    back="/admin/marketing/workflows"
    :back-label="t('marketing.workflows')"
  >
    <template #actions
      ><UBadge v-if="initial || data?.guide" :color="publishedBadgeColor(!!data?.guide?.published)" variant="subtle">{{
        t(data?.guide?.published ? 'marketing.studio.active' : 'marketing.workflowDraft')
      }}</UBadge>
      ><UButton v-if="data?.guide?.published" icon="i-lucide-link" variant="outline" @click="copyLink">{{
        t(copied ? 'marketing.studio.copied' : 'marketing.studio.copyLink')
      }}</UButton
      ><UButton v-if="data?.guide && !editing" icon="i-lucide-pencil" @click="editing = true">{{
        t('marketing.studio.editGuide')
      }}</UButton></template
    >
    <MarketingAlert
      v-if="error || optionError || (!isNew && !data?.guide)"
      color="error"
      :title="t('marketing.loadFailed')" />
    <template v-else
      ><MarketingAlert v-if="failure" color="error" :title="failure" class="mb-4" />
      <div :class="editing && step === 1 ? '' : 'mk-grid'">
        <section>
          <h2 class="mb-5">{{ t('marketing.studio.sequence') }}</h2>
          <div v-for="(key, i) in ['signupPage', 'downloadMail']" :key="key" class="flex items-start gap-3 pb-3">
            <span class="mk-icon rounded-full text-sm">{{ i + 1 }}</span
            ><button
              type="button"
              class="mk-tile flex-1 text-left"
              :class="step === i ? 'ring-2 ring-primary/60' : ''"
              @click="step = i"
            >
              <div class="flex-1">
                <strong>{{ t(`marketing.studio.${key}`) }}</strong>
                <p class="mk-note">{{ t(`marketing.studio.${key}Help`) }}</p>
              </div>
              <UIcon name="i-lucide-chevron-right" />
            </button>
          </div>
          <p v-if="data?.guide" class="mk-note mt-5">
            {{ t('marketing.studio.requests', { n: data.guide.requests }) }}
          </p>
          <UButton
            v-if="!editing && data?.guide?.newsletterId"
            variant="link"
            icon="i-lucide-list-tree"
            :to="{
              path: '/admin/marketing/workflows/new',
              query: { signup: data.guide.id, topic: data.guide.newsletterId }
            }"
            >{{ t('marketing.studio.addFollowup') }}</UButton
          >
          <UForm
            v-if="editing"
            novalidate
            :schema="guideSchema"
            :state="state"
            class="mk-box mt-5 space-y-4"
            @submit="save"
            @error="failure = t('marketing.studio.checkGuide')"
          >
            <UFormField name="name" :label="t('marketing.name')" required
              ><UInput v-model="state.name" class="w-full"
            /></UFormField>
            <template v-if="step === 0"
              ><UFormField name="newsletterId" :label="t('marketing.studio.newsletterChoice')"
                ><USelect
                  v-model="selection"
                  :items="[
                    { value: 'none', label: t('marketing.studio.noNewsletter') },
                    ...(options?.purposes ?? []).map((p) => ({ label: p.name, value: p.id }))
                  ]"
                  class="w-full"
              /></UFormField>
              <UCheckbox v-model="state.askPhone" :label="t('marketing.studio.askPhone')" /> </template
            ><USeparator /><UTabs
              v-model="lang"
              :items="portalLanguages"
              :aria-label="t('marketing.studio.language')"
              variant="link"
              :content="false"
              :ui="{ list: 'justify-start', trigger: 'grow-0' }"
            />
            <template v-if="step === 0"
              ><UFormField name="copy" :label="t('marketing.studio.pageTitle')"
                ><UFormField :name="'copy.' + lang + '.title'"
                  ><UInput v-model="state.copy[lang].title" class="w-full" /></UFormField></UFormField
              ><UFormField :name="'copy.' + lang + '.description'" :label="t('marketing.studio.intro')"
                ><UTextarea v-model="state.copy[lang].description" class="w-full"
              /></UFormField>
              <UFormField :name="'copy.' + lang + '.button'" :label="t('marketing.studio.buttonText')"
                ><UInput
                  v-model="state.copy[lang].button"
                  :placeholder="t('marketing.signup.guideButton', {}, { locale: lang })"
                  class="w-full"
              /></UFormField> </template
            ><template v-else
              ><UFormField v-if="isNew && templates.length" :label="t('marketing.templates.pickTemplate')"
                ><USelect
                  :model-value="selectedTemplateId || undefined"
                  class="w-full sm:w-64"
                  :items="templates.map((item) => ({ value: item.id, label: templateLabel(item) }))"
                  @update:model-value="applySelectedTemplate(String($event))"
              /></UFormField>
              <UFormField name="fileIds"
                ><MarketingLetterStudio
                  :key="lang + selectedTemplateId"
                  v-model="state.message[lang]"
                  context="download"
                  :language="lang"
                  :files="selectedFiles"
                  :newsletter="label ?? undefined"
                  :field-prefix="'message.' + lang"
                  @select="chooseFiles" /></UFormField
            ></template>
            <UCheckbox v-model="state.published" :label="t('marketing.studio.publishGuide')" />
            <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton></UForm
          >
        </section>
        <section v-if="!editing || step === 0">
          <div class="mk-bar">
            <h2>{{ t('marketing.studio.visitorView') }}</h2>
            <UTabs
              v-if="!editing"
              v-model="lang"
              :items="portalLanguages"
              :aria-label="t('marketing.studio.language')"
              variant="link"
              :content="false"
              :ui="{ list: 'justify-start', trigger: 'grow-0' }"
            />
          </div>
          <div v-if="step === 0" class="mk-box">
            <MarketingBrand class="mb-5" />
            <div class="mk-soft mb-6 rounded-lg p-5">
              <UIcon name="i-lucide-book-open" class="mb-3 size-7 text-primary" />
              <h2>{{ state.copy[lang].title || t('marketing.studio.newGuide') }}</h2>
              <p class="mt-2 text-sm">{{ state.copy[lang].description }}</p>
            </div>
            <MarketingSignupFields :form="publicForm" preview />
          </div>
          <MarketingLetter
            v-else
            :copy="state.message[lang]"
            :language="lang"
            :file-ids="state.fileIds"
            :newsletter="label ?? undefined"
          />
        </section></div></template
  ></MarketingWorkspace>
</template>
