<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import {
  appointmentSamples,
  appointmentStarters,
  portalAppointmentStarter,
  portalAppointmentStarterId
} from '../../shared/appointment-samples'
import { applyTemplateHtml, templateCopies } from '../../shared/letter-design'
import { starterTemplateDefaults, templateVisualStyle, type MarketingTemplate } from '../../shared/email-templates'
import { marketingEmailSchema, type MarketingEmailInput } from '../../shared/validation'
import type { Locale, MarketingEmail } from '../../shared/types'

const props = withDefaults(defineProps<{ emailId: string; position: number; kind?: 'marketing' | 'appointment' }>(), {
  kind: 'appointment'
})
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ use: [email: MarketingEmail] }>()
const api = useMarketing(),
  { t, locale } = useI18n(),
  { activeOrganizationId } = usePortalSession()
const language = ref<Locale>(locale.value === 'nl' ? 'nl' : 'en'),
  busy = ref(false),
  failure = ref(''),
  saveAsTemplate = ref(false)
const starter = computed(() =>
  props.kind === 'appointment' ? appointmentStarters.find((s) => s.id === props.emailId) : undefined
)
const [existingData, templatesData] = await Promise.all([
  useAsyncData(
    'marketing:sequence-letter:' + activeOrganizationId.value + ':' + props.kind + ':' + props.emailId,
    async () => {
      if (starter.value) {
        return {
          ...starter.value,
          name: starter.value.copy[language.value].subject,
          html: null as string | null
        }
      }
      if (props.kind === 'appointment' && (!props.emailId || props.emailId === portalAppointmentStarterId)) {
        const content = await api.templateContent('appointment')
        if (props.emailId || Object.keys(content).length) {
          const record = portalAppointmentStarter(content)
          return { ...record, name: record.copy[language.value].subject, html: null as string | null }
        }
        return null
      }
      if (!props.emailId) {
        return null
      }
      const record = await api.template(props.emailId)
      return {
        id: record.id,
        kind: record.kind,
        revision: record.revision,
        name: record.name,
        copy: applyTemplateHtml(structuredClone(toRaw(record.copy)), record.html, templateVisualStyle(record)),
        html: record.html
      }
    }
  ),
  useAsyncData('marketing:sequence-templates:' + activeOrganizationId.value + ':' + props.kind, () =>
    api.templates(props.kind)
  )
])
const existing = existingData.data
const error = computed(() => existingData.error.value || templatesData.error.value)
const templates = computed(() => templatesData.data.value ?? [])
const templateLabel = (item: MarketingTemplate) =>
  item.builtInStarter ? starterTemplateDefaults[item.builtInStarter].name[language.value] : item.name
const sample = (lang: Locale, field: 'subject' | 'body') =>
  appointmentSamples[lang][Math.min(props.position, 2)]![field]

function defaultInitialCopy() {
  if (props.kind === 'appointment') {
    return {
      nl: { subject: sample('nl', 'subject'), body: sample('nl', 'body') },
      en: { subject: sample('en', 'subject'), body: sample('en', 'body') }
    }
  }
  const preferred = templates.value.find((item) => item.defaultFor === 'newsletter') ?? templates.value[0]
  if (preferred) {
    const merged = applyTemplateHtml(
      structuredClone(toRaw(preferred.copy)),
      preferred.html,
      templateVisualStyle(preferred)
    )
    return { en: merged.en, nl: merged.nl }
  }
  return templateCopies('newsletter')
}

const initialCopy = structuredClone(toRaw(existing.value?.copy ?? defaultInitialCopy()))
const state = reactive<MarketingEmailInput>({
  name:
    existing.value?.name ??
    (props.kind === 'appointment'
      ? sample(language.value, 'subject')
      : initialCopy[language.value].subject || initialCopy.en.subject || initialCopy.nl.subject),
  kind: props.kind,
  copy: initialCopy
})
const selectedTemplateId = ref('')
const customHtml = ref<string | null>(existing.value?.html ?? null)
const schema = useProductFormSchema(marketingEmailSchema, (issue) => {
  if (issue.message === 'invalidEmailTemplate') {
    return t('marketing.invalidEmailTemplate')
  }
  if (issue.message === 'missingEmailCopy') {
    return t('marketing.missingEmailCopy')
  }
})

function applyTemplate(templateId: string) {
  const found = templates.value.find((item) => item.id === templateId)
  if (!found) {
    return
  }
  const merged = applyTemplateHtml(structuredClone(toRaw(found.copy)), found.html, templateVisualStyle(found))
  state.copy.en = merged.en
  state.copy.nl = merged.nl
  customHtml.value = found.html
  if (!state.name.trim() || state.name === existing.value?.name) {
    state.name = merged[language.value].subject || templateLabel(found)
  }
  selectedTemplateId.value = found.id
}

async function useLetter() {
  busy.value = true
  failure.value = ''
  try {
    const unchanged =
      !saveAsTemplate.value &&
      existing.value &&
      existing.value.name === state.name &&
      (['nl', 'en'] as const).every((l) => JSON.stringify(existing.value!.copy[l]) === JSON.stringify(state.copy[l]))
    if (unchanged && existing.value) {
      emit('use', existing.value)
      open.value = false
      return
    }
    const html = state.copy.en.design?.html ?? state.copy.nl.design?.html ?? customHtml.value ?? null
    const saved = await api.createTemplate({
      name: state.name.trim() || state.copy[language.value].subject || state.copy.en.subject || state.copy.nl.subject,
      kind: props.kind,
      copy: state.copy,
      html,
      isTemplate: saveAsTemplate.value
    })
    if (saveAsTemplate.value) {
      await refreshNuxtData('marketing:templates:' + activeOrganizationId.value)
    }
    await refreshNuxtData('marketing:email-options')
    emit('use', saved)
    open.value = false
  } catch (cause) {
    const code = (cause as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = t(code === 'DUPLICATE_NAME' ? 'marketing.duplicateEmail' : 'marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal v-if="open" v-model:open="open" :title="t('marketing.studio.editLetter')" :ui="{ content: 'sm:max-w-5xl' }">
    <template #body>
      <MarketingAlert
        v-if="error || failure"
        color="error"
        class="mb-4"
        :title="failure || t('marketing.loadFailed')"
      />
      <UForm
        v-if="!error"
        id="sequence-step-email-form"
        novalidate
        :schema="schema"
        :state="state"
        class="space-y-4"
        @submit="useLetter"
      >
        <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <UFormField name="name" :label="t('marketing.name')" required>
            <UInput v-model="state.name" class="w-full" />
          </UFormField>
          <UFormField v-if="templates.length" :label="t('marketing.templates.startFrom')">
            <USelect
              :model-value="selectedTemplateId || undefined"
              :placeholder="t('marketing.choose')"
              class="w-full"
              :items="templates.map((item) => ({ value: item.id, label: templateLabel(item) }))"
              @update:model-value="applyTemplate(String($event))"
            />
          </UFormField>
        </div>
        <UTabs
          v-model="language"
          :items="portalLanguages"
          :aria-label="t('marketing.studio.language')"
          variant="link"
          :content="false"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
        <MarketingLetterStudio
          :key="language + selectedTemplateId"
          v-model="state.copy[language]"
          :language="language"
          :appointment="kind === 'appointment'"
          :field-prefix="'copy.' + language"
        />
      </UForm>
    </template>
    <template v-if="!error" #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-3">
        <UCheckbox v-model="saveAsTemplate" :label="t('marketing.templates.alsoSaveAsTemplate')" />
        <div class="flex items-center gap-2">
          <UButton color="neutral" variant="outline" :disabled="busy" @click="open = false">{{
            t('marketing.cancel')
          }}</UButton>
          <UButton type="submit" form="sequence-step-email-form" :loading="busy">{{
            t('marketing.studio.useLetter')
          }}</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
