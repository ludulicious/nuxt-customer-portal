<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { emailKeysByKind, topicInvitationBodyKeys } from '../../shared/email-placeholders'
import { marketingEmailPreviewSchema, marketingEmailSchema, type MarketingEmailInput } from '../../shared/validation'
import type { Locale, MarketingEmail, MarketingEmailPreview, MarketingEmailSettings } from '../../shared/types'

const props = defineProps<{
  email: MarketingEmail | null
  settings: MarketingEmailSettings
  busy: boolean
  failure?: string
}>()
const emit = defineEmits<{ save: [input: MarketingEmailInput]; cancel: [] }>()
const { t, locale } = useI18n()
const api = useMarketing()
const conditionalExample = { opening: '{{#if contact_name}}', otherwise: '{{else}}', closing: '{{/if}}' }
const state = reactive<MarketingEmailInput & { kind: NonNullable<MarketingEmailInput['kind']> }>({
  kind: props.email?.kind ?? 'marketing',
  name: props.email?.name ?? '',
  copy: {
    en: { subject: '', body: '', ...props.email?.copy.en },
    nl: { subject: '', body: '', ...props.email?.copy.nl }
  }
})
const locales = computed(() =>
  [props.settings.defaultLocale, ...portalLanguages.map((language) => language.value)]
    .filter(
      (language, index, all) =>
        all.indexOf(language) === index &&
        (props.settings.languages.includes(language) || !!state.copy[language].subject || !!state.copy[language].body)
    )
    .map((language) => portalLanguages.find((entry) => entry.value === language)!)
)
const selectedLanguage = ref(
  locales.value.find(({ value }) => value === locale.value)?.value ?? props.settings.defaultLocale
)
const fields = computed(() => state.copy[selectedLanguage.value])
const emailKindHelp = computed(() => {
  if (state.kind === 'appointment') {
    return t('marketing.appointmentEmailHelp')
  }
  if (state.kind === 'topic-invitation') {
    return t('marketing.topicInvitationEmailHelp')
  }
  return undefined
})
function placeholderItems(keys: readonly string[]) {
  return keys.map((key) => ({
    label: t(`marketing.placeholders.${key}`) + ' ({{' + key + '}})',
    value: '{{' + key + '}}'
  }))
}
const subjectPlaceholders = computed(() => placeholderItems(emailKeysByKind[state.kind]))
const bodyPlaceholders = computed(() =>
  state.kind === 'topic-invitation' ? placeholderItems(topicInvitationBodyKeys) : subjectPlaceholders.value
)
const confirmLinkExample = computed(() => `[${t('marketing.confirmationLinkExample')}]({{confirmation_url}})`)
const confirmButtonExample = computed(
  () => `<a class="button" href="{{confirmation_url}}">${t('marketing.confirmationLinkExample')}</a>`
)
const subjectPlaceholder = ref<string>()
function insertSubjectPlaceholder(value: string) {
  fields.value.subject += value
  subjectPlaceholder.value = undefined
}
const schema = useProductFormSchema(marketingEmailSchema, (issue) => {
  if (issue.message === 'invalidEmailTemplate') {
    return t('marketing.invalidEmailTemplate')
  }
  if (issue.message === 'missingEmailCopy') {
    return t('marketing.missingEmailCopy')
  }
})
const form = useTemplateRef('form')
const root = useTemplateRef<HTMLElement>('root')
const preview = shallowRef<{
  language: Locale
  kind: typeof state.kind
  source: typeof state.copy.en
  message: MarketingEmailPreview
}>()
const previewFailure = ref(false)
const previewPending = ref(false)
const currentPreview = computed(() => {
  const saved = preview.value
  return saved?.language === selectedLanguage.value &&
    saved.kind === state.kind &&
    saved.source.subject === fields.value.subject &&
    saved.source.body === fields.value.body
    ? saved.message
    : undefined
})

async function showPreview() {
  const parsed = marketingEmailPreviewSchema.safeParse({
    ...fields.value,
    kind: state.kind,
    locale: selectedLanguage.value
  })
  if (!parsed.success) {
    form.value?.setErrors(
      parsed.error.issues.map((issue) => ({
        name: ['copy', selectedLanguage.value, ...issue.path].join('.'),
        message: t(
          issue.message === 'invalidEmailTemplate' ? 'marketing.invalidEmailTemplate' : 'products.validation.format'
        )
      }))
    )
    return
  }
  const language = selectedLanguage.value
  const source = { ...fields.value }
  form.value?.clear()
  previewFailure.value = false
  previewPending.value = true
  try {
    preview.value = { language, kind: parsed.data.kind, source, message: await api.previewEmail(parsed.data) }
  } catch {
    previewFailure.value = true
  } finally {
    previewPending.value = false
  }
}

async function focusError(event: { errors: Array<{ name?: string }> }) {
  const language = event.errors[0]?.name?.match(/^copy\.(en|nl)\./)?.[1]
  if (language === 'en' || language === 'nl') {
    selectedLanguage.value = language
  }
  await nextTick()
  root.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}
</script>

<template>
  <div ref="root" class="scroll-mt-20" @keydown.esc.stop="!busy && emit('cancel')">
    <UCard>
      <template #header>
        <div class="flex items-center justify-between gap-3">
          <h2 class="font-semibold">{{ t(email ? 'marketing.editEmail' : 'marketing.newEmail') }}</h2>
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            :aria-label="t('marketing.cancel')"
            :disabled="busy"
            @click="emit('cancel')"
          />
        </div>
      </template>
      <MarketingAlert v-if="failure" class="mb-4" color="error" :title="failure" />
      <UForm
        ref="form"
        :schema="schema"
        :state="state"
        novalidate
        class="space-y-4"
        @submit="emit('save', $event.data)"
        @error="focusError"
      >
        <UFormField name="kind" :label="t('marketing.emailKindLabel')" :description="emailKindHelp">
          <USelect
            v-model="state.kind"
            :items="[
              { value: 'marketing', label: t('marketing.emailKinds.marketing') },
              { value: 'appointment', label: t('marketing.emailKinds.appointment') },
              { value: 'topic-invitation', label: t('marketing.emailKinds.topic-invitation') }
            ]"
            :disabled="!!email"
            class="w-full sm:w-64"
          />
        </UFormField>
        <UFormField name="name" :label="t('marketing.name')" required>
          <UInput v-model="state.name" class="w-full" />
        </UFormField>
        <UFormField name="copy">
          <UTabs
            v-model="selectedLanguage"
            :items="locales"
            variant="link"
            :content="false"
            :ui="{ list: 'justify-start', trigger: 'grow-0' }"
          />
        </UFormField>
        <MarketingLetterStudio
          v-if="state.kind !== 'topic-invitation'"
          :key="selectedLanguage + state.kind"
          v-model="state.copy[selectedLanguage]"
          :language="selectedLanguage"
          :field-prefix="'copy.' + selectedLanguage"
          :context="state.kind === 'appointment' ? 'appointment' : undefined"
        />
        <div v-else :key="selectedLanguage" class="space-y-4">
          <UFormField :name="'copy.' + selectedLanguage + '.subject'" :label="t('marketing.subject')">
            <div class="flex flex-wrap items-start gap-2">
              <UInput v-model="fields.subject" class="min-w-36 flex-1" />
              <USelect
                v-model="subjectPlaceholder"
                :items="subjectPlaceholders"
                :placeholder="t('marketing.insertPlaceholder')"
                :aria-label="t('marketing.subjectPlaceholder')"
                class="max-w-full"
                @update:model-value="insertSubjectPlaceholder"
              />
            </div>
          </UFormField>
          <UFormField :name="'copy.' + selectedLanguage + '.body'" :label="t('marketing.message')">
            <PortalMarkdownEditor v-model="fields.body" :placeholders="bodyPlaceholders" :rows="8" />
            <template v-if="state.kind === 'topic-invitation'" #help>
              <p class="break-words">{{ t('marketing.confirmationLinkHelp', { link: confirmLinkExample }) }}</p>
              <p class="break-words">{{ t('marketing.confirmationButtonHelp', { button: confirmButtonExample }) }}</p>
            </template>
          </UFormField>
          <MarketingFiles @insert="fields.body = [fields.body, $event].filter(Boolean).join('\n\n')" />
          <p class="text-sm text-muted">{{ t('marketing.conditionalHelp', conditionalExample) }}</p>
          <UButton
            type="button"
            variant="outline"
            color="neutral"
            icon="i-lucide-eye"
            :disabled="!fields.subject.trim() || !fields.body.trim() || busy"
            :loading="previewPending"
            @click="showPreview"
          >
            {{ t('marketing.previewEmail') }}
          </UButton>
          <MarketingAlert v-if="previewFailure" color="error" :title="t('marketing.loadFailed')" />
          <div v-if="currentPreview" class="space-y-2">
            <p class="text-sm text-muted">{{ t('marketing.previewSample') }}</p>
            <MarketingEmailMessage
              :message="currentPreview"
              :document-language="state.kind === 'topic-invitation' ? selectedLanguage : undefined"
            />
          </div>
        </div>
        <div class="flex justify-end gap-2">
          <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
            t('marketing.cancel')
          }}</UButton>
          <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton>
        </div>
      </UForm>
    </UCard>
  </div>
</template>
