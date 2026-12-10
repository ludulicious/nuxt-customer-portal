<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { emailKeysByKind, topicInvitationBodyKeys } from '../../../../../shared/email-placeholders'
import { defaultLayout, layoutFields, layoutHtmlSchema } from '../../../../../shared/template-html'
import {
  newLetterCopy,
  templateCopies,
  templateStarterRole,
  type LetterTemplate
} from '../../../../../shared/letter-design'
import {
  marketingTemplateSchema,
  starterTemplateDefaults,
  templateVisualStyle,
  type MarketingTemplate
} from '../../../../../shared/email-templates'
import { marketingEmailPreviewSchema, type EmailKind } from '../../../../../shared/validation'
import type { Locale, MarketingEmailPreview } from '../../../../../shared/types'

definePageMeta({ key: (route) => route.fullPath })

const api = useMarketing()
const route = useRoute()
const { t, locale } = useI18n()
const { activeOrganizationId } = usePortalSession()

const rawId = decodeURIComponent(String(route.params.id))
const isNew = rawId === 'new'
const duplicateId = isNew && typeof route.query.duplicate === 'string' ? route.query.duplicate : ''
const starterRole = templateStarterRole(rawId)
const preferredLanguage = computed<Locale>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const { data: loaded, error: loadError } = await useAsyncData(
  'marketing:template:' + activeOrganizationId.value + ':' + rawId + ':' + duplicateId,
  async (): Promise<MarketingTemplate | null> => {
    if (duplicateId) {
      return api.template(duplicateId)
    }
    if (isNew) {
      return null
    }
    return api.template(rawId)
  }
)

function initialState() {
  const source = loaded.value
  if (source) {
    const style = templateVisualStyle(source)
    const baseName = source.builtInStarter
      ? starterTemplateDefaults[source.builtInStarter].name[preferredLanguage.value]
      : source.name
    return {
      name: duplicateId ? `${baseName} (${t('marketing.templates.copySuffix')})` : baseName,
      kind: source.kind,
      defaultFor: duplicateId ? null : source.defaultFor,
      visualStyle: style,
      copy: structuredClone(toRaw(source.copy)),
      html: source.html ?? defaultLayout(style),
      revision: duplicateId || source.builtInStarter ? 0 : source.revision,
      builtInStarter: duplicateId ? undefined : source.builtInStarter
    }
  }
  const requestedKind: EmailKind =
    route.query.kind === 'appointment' || route.query.kind === 'topic-invitation' ? route.query.kind : 'marketing'
  const style: LetterTemplate = requestedKind === 'appointment' ? 'appointment' : 'newsletter'
  return {
    name: '',
    kind: requestedKind,
    defaultFor: null as LetterTemplate | null,
    visualStyle: style,
    copy:
      requestedKind === 'topic-invitation'
        ? { en: { subject: '', body: '' }, nl: { subject: '', body: '' }, format: 'markdown' as const }
        : { ...templateCopies(style), format: 'markdown' as const },
    html: defaultLayout(style),
    revision: 0,
    builtInStarter: undefined as LetterTemplate | undefined
  }
}

const init = initialState()
const savedSnapshot = ref(
  JSON.stringify({
    name: init.name,
    kind: init.kind,
    defaultFor: init.defaultFor,
    copy: init.copy,
    html: init.html
  })
)
const state = reactive({
  name: init.name,
  kind: init.kind,
  defaultFor: init.defaultFor,
  visualStyle: init.visualStyle,
  copy: init.copy,
  html: init.html,
  revision: init.revision,
  builtInStarter: init.builtInStarter
})

const language = ref<Locale>(preferredLanguage.value)
const showHtml = ref(false)
const busy = ref(false)
const justSaved = ref(false)
const problem = ref('')
const conflict = ref(false)
const form = useTemplateRef('form')

const isTopicInvitation = computed(() => state.kind === 'topic-invitation')
const canChangeKind = computed(() => isNew || Boolean(state.builtInStarter))
const standardHtml = computed(() => defaultLayout(state.visualStyle))
const sample = computed(() => state.copy[language.value])
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const currentSnapshot = computed(() =>
  JSON.stringify({
    name: state.name,
    kind: state.kind,
    defaultFor: state.defaultFor,
    copy: state.copy,
    html: state.html
  })
)
const dirty = computed(() => isNew || Boolean(duplicateId) || currentSnapshot.value !== savedSnapshot.value)

watch(
  () => [state.name, state.kind, state.defaultFor, state.copy, state.html],
  () => {
    justSaved.value = false
    if (!conflict.value) {
      problem.value = ''
    }
  },
  { deep: true, flush: 'sync' }
)

function changeKind(next: EmailKind) {
  if (next === state.kind) {
    return
  }
  const previousDefaultHtml = defaultLayout(state.visualStyle)
  state.kind = next
  if (next === 'topic-invitation') {
    state.defaultFor = null
    showHtml.value = false
    return
  }
  if (
    (next === 'marketing' && state.defaultFor === 'appointment') ||
    (next === 'appointment' && state.defaultFor !== 'appointment')
  ) {
    state.defaultFor = null
  }
  const nextStyle: LetterTemplate = next === 'appointment' ? 'appointment' : 'newsletter'
  if (state.html === previousDefaultHtml) {
    state.html = defaultLayout(nextStyle)
  }
  setVisualStyle(nextStyle)
}

function setVisualStyle(next: LetterTemplate) {
  const previousDefault = defaultLayout(state.visualStyle)
  state.visualStyle = next
  for (const lang of ['en', 'nl'] as const) {
    const letter = state.copy[lang]
    state.copy[lang] = {
      ...letter,
      design: { ...letter.design, template: next }
    }
  }
  if (state.html.trim() === previousDefault) {
    state.html = defaultLayout(next)
  }
}

const defaultOptions = computed(() => {
  if (state.kind === 'appointment') {
    return [
      { value: 'none', label: t('marketing.templates.noDefault') },
      { value: 'appointment', label: t('marketing.templates.defaultAppointment') }
    ]
  }
  return [
    { value: 'none', label: t('marketing.templates.noDefault') },
    { value: 'newsletter', label: t('marketing.templates.defaultMailing') },
    { value: 'download', label: t('marketing.templates.defaultDownload') }
  ]
})
const selectedDefault = computed({
  get: () => state.defaultFor ?? 'none',
  set: (value: string) => {
    state.defaultFor = value === 'none' ? null : (value as LetterTemplate)
  }
})

function formatHtmlIssue(issue: { code: string; message: string }) {
  if (issue.code === 'too_big') {
    return t('marketing.layouts.tooLong')
  }
  if (issue.message.startsWith('missing:')) {
    return t('marketing.layouts.missing', { token: '{{' + issue.message.slice(8) + '}}' })
  }
  if (issue.message === 'missingActionUrl') {
    return t('marketing.layouts.missingActionUrl', { token: '{{action_url}}' })
  }
  const unknown = issue.message.match(/^Unknown .* placeholder: (\w+)$/)
  if (unknown) {
    return t('marketing.layouts.unknown', { token: '{{' + unknown[1] + '}}' })
  }
  return t('marketing.layouts.invalid')
}

const htmlValidation = computed(() => {
  if (isTopicInvitation.value) {
    return undefined
  }
  const result = layoutHtmlSchema.safeParse(state.html)
  return result.success ? undefined : formatHtmlIssue(result.error.issues[0]!)
})

const formState = computed(() => ({
  name: state.name,
  kind: state.kind,
  copy: state.copy,
  html: isTopicInvitation.value ? null : state.html.trim() === standardHtml.value ? null : state.html,
  defaultFor: isTopicInvitation.value ? null : state.defaultFor,
  revision: state.revision || undefined
}))

const schema = useProductFormSchema(marketingTemplateSchema, (issue) => {
  if (issue.path[0] === 'html') {
    return formatHtmlIssue(issue)
  }
  if (issue.message === 'invalidEmailTemplate') {
    return t('marketing.invalidEmailTemplate')
  }
  if (issue.message === 'missingEmailCopy') {
    return t('marketing.missingEmailCopy')
  }
})

function reportFormError(event: { errors: { name?: string }[] }) {
  if (htmlValidation.value) {
    showHtml.value = true
    return
  }
  showHtml.value = false
  const lang = event.errors[0]?.name?.split('.')[1]
  if (lang === 'nl' || lang === 'en') {
    language.value = lang
  }
}

const token = (field: string) => '{{' + field + '}}'
const requiredHelp = computed(() =>
  t('marketing.layouts.required', { body: token('body'), actions: token('actions'), footer: token('footer') })
)
const repeatHelp = computed(() =>
  t('marketing.layouts.repeat', {
    open: token('#each actions'),
    close: token('/each'),
    url: token('action_url'),
    label: token('action_label')
  })
)

const defaultCopyForLanguage = computed(() => newLetterCopy(state.visualStyle, language.value))

async function save() {
  if (busy.value || conflict.value || htmlValidation.value) {
    return
  }
  busy.value = true
  problem.value = ''
  try {
    const payload = formState.value
    const saved =
      isNew || duplicateId
        ? await api.createTemplate(payload)
        : await api.updateTemplate(rawId, { ...payload, revision: state.revision || undefined })
    await refreshNuxtData('marketing:templates:' + activeOrganizationId.value)
    await refreshNuxtData('marketing:email-options')
    state.revision = saved.revision
    state.builtInStarter = undefined
    state.defaultFor = saved.defaultFor
    state.html = saved.html ?? defaultLayout(state.visualStyle)
    savedSnapshot.value = JSON.stringify({
      name: state.name,
      kind: state.kind,
      defaultFor: state.defaultFor,
      copy: state.copy,
      html: state.html
    })
    justSaved.value = true
    if (isNew || duplicateId || starterRole) {
      await navigateTo('/admin/marketing/templates/' + encodeURIComponent(saved.id), { replace: true })
    }
  } catch (error) {
    const cause = error as { statusCode?: number; data?: { data?: { code?: string } } }
    if (cause.statusCode === 409 && cause.data?.data?.code === 'DUPLICATE_NAME') {
      problem.value = t('marketing.duplicateEmail')
    } else if (cause.statusCode === 409) {
      conflict.value = true
      problem.value = t('marketing.layouts.conflict')
    } else {
      problem.value = t('marketing.saveFailed')
    }
  } finally {
    busy.value = false
  }
}

const deleteOpen = ref(false)
const deleteBusy = ref(false)
async function confirmDelete() {
  if (deleteBusy.value || isNew || state.builtInStarter) {
    return
  }
  deleteBusy.value = true
  problem.value = ''
  try {
    await api.deleteTemplate(rawId)
    await refreshNuxtData('marketing:templates:' + activeOrganizationId.value)
    await refreshNuxtData('marketing:email-options')
    await navigateTo('/admin/marketing/templates', { replace: true })
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    problem.value = t(code === 'TEMPLATE_IN_USE' ? 'marketing.templates.inUse' : 'marketing.saveFailed')
    deleteOpen.value = false
  } finally {
    deleteBusy.value = false
  }
}

const useRouteTarget = computed(() => {
  const id = isNew ? '' : rawId
  if (state.kind === 'appointment') {
    return id && !starterRole
      ? '/admin/marketing/workflows/new?start=appointment&template=' + encodeURIComponent(id)
      : '/admin/marketing/workflows/new?start=appointment&template=appointment'
  }
  if (state.defaultFor === 'download' || state.visualStyle === 'download') {
    return id ? '/admin/marketing/downloads/new?template=' + encodeURIComponent(id) : '/admin/marketing/downloads/new'
  }
  return id
    ? '/admin/marketing/mailings/new?template=' + encodeURIComponent(id)
    : '/admin/marketing/mailings/new?template=newsletter'
})

// Topic-invitation preview helpers
const conditionalExample = { opening: '{{#if contact_name}}', otherwise: '{{else}}', closing: '{{/if}}' }
const topicFields = computed(() => state.copy[language.value])
const subjectPlaceholder = ref<string>()
const subjectPlaceholders = computed(() =>
  emailKeysByKind['topic-invitation'].map((key) => ({
    label: t(`marketing.placeholders.${key}`) + ' ({{' + key + '}})',
    value: '{{' + key + '}}'
  }))
)
const bodyPlaceholders = computed(() =>
  topicInvitationBodyKeys.map((key) => ({
    label: t(`marketing.placeholders.${key}`) + ' ({{' + key + '}})',
    value: '{{' + key + '}}'
  }))
)
const confirmLinkExample = computed(() => `[${t('marketing.confirmationLinkExample')}]({{confirmation_url}})`)
const confirmButtonExample = computed(
  () => `<a class="button" href="{{confirmation_url}}">${t('marketing.confirmationLinkExample')}</a>`
)
function insertSubjectPlaceholder(value: string) {
  topicFields.value.subject += value
  subjectPlaceholder.value = undefined
}
const topicPreview = shallowRef<MarketingEmailPreview>()
const topicPreviewPending = ref(false)
const topicPreviewFailure = ref(false)
async function showTopicPreview() {
  const parsed = marketingEmailPreviewSchema.safeParse({
    ...topicFields.value,
    kind: 'topic-invitation',
    locale: language.value
  })
  if (!parsed.success) {
    form.value?.setErrors(
      parsed.error.issues.map((issue) => ({
        name: ['copy', language.value, ...issue.path].join('.'),
        message: t(
          issue.message === 'invalidEmailTemplate' ? 'marketing.invalidEmailTemplate' : 'products.validation.format'
        )
      }))
    )
    return
  }
  topicPreviewFailure.value = false
  topicPreviewPending.value = true
  try {
    topicPreview.value = await api.previewEmail(parsed.data)
  } catch {
    topicPreviewFailure.value = true
  } finally {
    topicPreviewPending.value = false
  }
}
</script>

<template>
  <MarketingWorkspace
    :title="state.name || t('marketing.templates.new')"
    back="/admin/marketing/templates"
    :back-label="t('marketing.letters.templates')"
  >
    <template #actions>
      <UButton
        v-if="!isNew"
        variant="outline"
        color="neutral"
        icon="i-lucide-copy"
        :to="'/admin/marketing/templates/new?duplicate=' + encodeURIComponent(rawId)"
        >{{ t('marketing.templates.duplicate') }}</UButton
      >
      <UButton
        v-if="!isNew && !state.builtInStarter"
        variant="outline"
        color="error"
        icon="i-lucide-trash-2"
        @click="deleteOpen = true"
        >{{ t('marketing.templates.delete') }}</UButton
      >
    </template>

    <MarketingAlert v-if="loadError" color="error" :title="t('marketing.loadFailed')" />

    <div v-else :class="isTopicInvitation ? 'mx-auto max-w-4xl' : 'grid items-start gap-5 xl:grid-cols-2'">
      <UForm
        ref="form"
        novalidate
        :schema="schema"
        :state="formState"
        class="mk-box min-w-0 space-y-4"
        @submit="save"
        @error="reportFormError"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2>{{ state.name || t('marketing.templates.new') }}</h2>
          <span class="text-sm text-muted" role="status">{{
            dirty
              ? t('marketing.layouts.unsaved')
              : justSaved
                ? t('marketing.layouts.saved')
                : state.builtInStarter
                  ? t('marketing.templates.starter')
                  : t('marketing.layouts.custom')
          }}</span>
        </div>

        <UFormField name="name" :label="t('marketing.name')" required>
          <UInput v-model="state.name" class="w-full" />
        </UFormField>

        <div class="grid gap-3 sm:grid-cols-2">
          <UFormField name="kind" :label="t('marketing.templates.usedFor')">
            <USelect
              :model-value="state.kind"
              :disabled="!canChangeKind"
              class="w-full"
              :items="[
                { value: 'marketing', label: t('marketing.templates.usedForMarketing') },
                { value: 'appointment', label: t('marketing.templates.usedForAppointment') },
                { value: 'topic-invitation', label: t('marketing.templates.usedForInvitation') }
              ]"
              @update:model-value="changeKind($event as EmailKind)"
            />
          </UFormField>
          <UFormField v-if="!isTopicInvitation" name="defaultFor" :label="t('marketing.templates.defaultFor')">
            <USelect v-model="selectedDefault" :items="defaultOptions" class="w-full" />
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

        <div v-if="!isTopicInvitation" class="flex flex-wrap items-center justify-between gap-2">
          <USelect
            :model-value="state.visualStyle"
            :aria-label="t('marketing.templates.visualStyle')"
            class="w-44 shrink-0"
            :items="[
              { value: 'newsletter', label: t('marketing.templates.styleBanner') },
              { value: 'download', label: t('marketing.templates.styleCover') },
              { value: 'appointment', label: t('marketing.templates.styleSimple') }
            ]"
            @update:model-value="setVisualStyle($event as LetterTemplate)"
          />
          <UButton
            type="button"
            size="sm"
            variant="ghost"
            color="neutral"
            :icon="showHtml ? 'i-lucide-pencil' : 'i-lucide-code-xml'"
            :aria-expanded="showHtml"
            @click="showHtml = !showHtml"
            >{{ t(showHtml ? 'marketing.visual.editContent' : 'marketing.visual.editHtml') }}</UButton
          >
        </div>

        <template v-if="isTopicInvitation">
          <UFormField :name="'copy.' + language + '.subject'" :label="t('marketing.subject')">
            <div class="flex flex-wrap items-start gap-2">
              <UInput v-model="topicFields.subject" class="min-w-36 flex-1" />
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
          <UFormField :name="'copy.' + language + '.body'" :label="t('marketing.message')">
            <PortalMarkdownEditor v-model="topicFields.body" :placeholders="bodyPlaceholders" :rows="8" />
            <template #help>
              <p class="break-words">{{ t('marketing.confirmationLinkHelp', { link: confirmLinkExample }) }}</p>
              <p class="break-words">{{ t('marketing.confirmationButtonHelp', { button: confirmButtonExample }) }}</p>
            </template>
          </UFormField>
          <MarketingFiles @insert="topicFields.body = [topicFields.body, $event].filter(Boolean).join('\n\n')" />
          <p class="text-sm text-muted">{{ t('marketing.conditionalHelp', conditionalExample) }}</p>
          <UButton
            type="button"
            variant="outline"
            color="neutral"
            icon="i-lucide-eye"
            :disabled="!topicFields.subject.trim() || !topicFields.body.trim() || busy"
            :loading="topicPreviewPending"
            @click="showTopicPreview"
            >{{ t('marketing.previewEmail') }}</UButton
          >
          <MarketingAlert v-if="topicPreviewFailure" color="error" :title="t('marketing.loadFailed')" />
          <MarketingEmailMessage v-if="topicPreview" :message="topicPreview" :document-language="language" />
        </template>

        <div v-else-if="!showHtml">
          <MarketingLetterStudio
            :key="language + state.visualStyle + state.kind"
            v-model="state.copy[language]"
            :language="language"
            :context="state.visualStyle"
            :appointment="state.kind === 'appointment'"
            layout-editor
            :field-prefix="'copy.' + language"
          />
        </div>

        <template v-else>
          <UFormField name="html" :label="t('marketing.layouts.html')" :error="htmlValidation">
            <UTextarea
              v-model="state.html"
              :disabled="busy"
              :rows="21"
              spellcheck="false"
              autocapitalize="off"
              wrap="off"
              class="w-full"
              :ui="{ base: 'font-mono text-xs leading-relaxed' }"
            />
          </UFormField>
          <details class="rounded-md border border-default px-3 py-2 text-sm">
            <summary class="cursor-pointer font-medium">{{ t('marketing.layouts.placeholders') }}</summary>
            <p class="mt-2 text-muted">{{ requiredHelp }}</p>
            <p class="my-2 text-muted">{{ repeatHelp }}</p>
            <div class="flex flex-wrap gap-2">
              <code v-for="field in layoutFields" :key="field" class="rounded bg-elevated px-1">{{
                token(field)
              }}</code>
            </div>
          </details>
        </template>

        <MarketingAlert v-if="problem" color="error" :title="problem" />

        <div class="flex flex-wrap justify-between gap-2">
          <UButton
            v-if="!isTopicInvitation && showHtml"
            type="button"
            color="neutral"
            variant="ghost"
            icon="i-lucide-rotate-ccw"
            :disabled="busy || state.html === standardHtml"
            @click="state.html = standardHtml"
            >{{ t('marketing.layouts.restore') }}</UButton
          >
          <UButton
            v-if="!isTopicInvitation && !showHtml && !same(sample, defaultCopyForLanguage)"
            type="button"
            variant="ghost"
            color="neutral"
            icon="i-lucide-rotate-ccw"
            :disabled="busy"
            @click="state.copy[language] = defaultCopyForLanguage"
            >{{ t('marketing.visual.resetContent') }}</UButton
          >
          <UButton class="ml-auto" type="submit" icon="i-lucide-save" :disabled="!dirty || conflict" :loading="busy">{{
            t('marketing.layouts.save')
          }}</UButton>
        </div>
      </UForm>

      <div v-if="!isTopicInvitation" class="min-w-0 space-y-3">
        <MarketingLetter
          :key="state.visualStyle + state.kind"
          :copy="sample"
          :language="language"
          :file-ids="state.visualStyle === 'download' ? (sample.design?.files ?? []).map((f) => f.id) : undefined"
          :appointment="state.kind === 'appointment'"
          :template-html="state.html"
          :invalid-layout="!!htmlValidation"
        />
        <UButton :to="useRouteTarget" trailing-icon="i-lucide-arrow-right" variant="outline">{{
          t('marketing.letters.useTemplate')
        }}</UButton>
      </div>
    </div>

    <ConfirmationModal
      v-if="deleteOpen"
      v-model:open="deleteOpen"
      title="marketing.templates.delete"
      message="marketing.templates.deleteConfirm"
      :message-params="{ name: state.name }"
      confirm-text="marketing.templates.delete"
      confirm-color="error"
      @confirm="confirmDelete"
    />
  </MarketingWorkspace>
</template>
