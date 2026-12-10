<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { emailKeysByKind, topicInvitationBodyKeys } from '../../../../../shared/email-placeholders'
import { defaultLayout, layoutFields, validateLayoutHtml } from '../../../../../shared/template-html'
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
import { builtInVisualStyleDefaults, type VisualStyle } from '../../../../../shared/visual-styles'
import { marketingEmailPreviewSchema, type EmailKind } from '../../../../../shared/validation'
import type { Locale, MarketingEmailPreview } from '../../../../../shared/types'

definePageMeta({ key: (route) => route.path })

const api = useMarketing()
const route = useRoute()
const toast = useToast()
const { t, locale } = useI18n()
const { activeOrganizationId } = usePortalSession()

const rawId = decodeURIComponent(String(route.params.id))
const isNew = rawId === 'new'
const duplicateId = isNew && typeof route.query.duplicate === 'string' ? route.query.duplicate : ''
const starterRole = templateStarterRole(rawId)
const preferredLanguage = computed<Locale>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const listPath = '/admin/marketing/templates'
const backTo = computed(() => {
  const value = route.query.returnTo
  return typeof value === 'string' && (value === listPath || value.startsWith(`${listPath}?`)) ? value : listPath
})
const isArchived = computed(() => Boolean(loaded.value?.archivedAt))
const editing = computed(() => !isArchived.value && (isNew || Boolean(duplicateId) || route.query.edit === 'true'))
const editLocation = (edit: boolean) => ({
  path: route.path,
  query: edit ? { ...route.query, edit: 'true' } : { ...route.query, edit: undefined }
})

const [loadedResult, visualStylesResult] = await Promise.all([
  useAsyncData(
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
  ),
  useAsyncData('marketing:visual-styles:' + activeOrganizationId.value + ':active', () => api.visualStyles('active'))
])
const loaded = loadedResult.data
const loadError = loadedResult.error
const visualStyles = computed(() => visualStylesResult.data.value ?? [])

function resolveStyleRecord(styleId: string | undefined, fallbackRole: LetterTemplate): VisualStyle | undefined {
  if (styleId) {
    const byId = visualStyles.value.find((item) => item.id === styleId)
    if (byId) {
      return byId
    }
  }
  return (
    visualStyles.value.find((item) => item.builtInRole === fallbackRole) ??
    visualStyles.value.find((item) => item.baseLayout === fallbackRole)
  )
}

function visualStyleDisplayName(style: VisualStyle) {
  return style.builtInRole && style.revision === 0
    ? builtInVisualStyleDefaults[style.builtInRole].name[language.value]
    : style.name
}

function buildStateFromSource(source: MarketingTemplate | null) {
  if (source) {
    const style = templateVisualStyle(source)
    const savedStyleId = source.copy.en.design?.visualStyleId ?? source.copy.nl.design?.visualStyleId
    const matchedStyle = resolveStyleRecord(savedStyleId, style)
    const baseName = source.builtInStarter
      ? starterTemplateDefaults[source.builtInStarter].name[preferredLanguage.value]
      : source.name
    return {
      name: duplicateId ? `${baseName} (${t('marketing.templates.copySuffix')})` : baseName,
      kind: source.kind,
      defaultFor: duplicateId ? null : source.defaultFor,
      visualStyle: matchedStyle?.baseLayout ?? style,
      visualStyleId: savedStyleId ?? matchedStyle?.id ?? `builtin:${style}`,
      copy: structuredClone(toRaw(source.copy)),
      html: source.html ?? matchedStyle?.html ?? defaultLayout(style),
      revision: duplicateId || source.builtInStarter ? 0 : source.revision,
      builtInStarter: duplicateId ? undefined : source.builtInStarter
    }
  }
  const requestedKind: EmailKind =
    route.query.kind === 'appointment' || route.query.kind === 'topic-invitation' ? route.query.kind : 'marketing'
  const style: LetterTemplate = requestedKind === 'appointment' ? 'appointment' : 'newsletter'
  const matchedStyle = resolveStyleRecord(undefined, style)
  return {
    name: '',
    kind: requestedKind,
    defaultFor: null as LetterTemplate | null,
    visualStyle: matchedStyle?.baseLayout ?? style,
    visualStyleId: matchedStyle?.id ?? `builtin:${style}`,
    copy:
      requestedKind === 'topic-invitation'
        ? { en: { subject: '', body: '' }, nl: { subject: '', body: '' }, format: 'markdown' as const }
        : { ...templateCopies(style), format: 'markdown' as const },
    html: matchedStyle?.html ?? defaultLayout(style),
    revision: 0,
    builtInStarter: undefined as LetterTemplate | undefined
  }
}

const init = buildStateFromSource(loaded.value ?? null)
const savedSnapshot = ref(
  JSON.stringify({
    name: init.name,
    kind: init.kind,
    defaultFor: init.defaultFor,
    visualStyleId: init.visualStyleId,
    copy: init.copy,
    html: init.html
  })
)
const state = reactive({
  name: init.name,
  kind: init.kind,
  defaultFor: init.defaultFor,
  visualStyle: init.visualStyle,
  visualStyleId: init.visualStyleId,
  copy: init.copy,
  html: init.html,
  revision: init.revision,
  builtInStarter: init.builtInStarter
})

const language = ref<Locale>(preferredLanguage.value)
const showHtml = ref(false)
const busy = ref(false)
const problem = ref('')
const conflict = ref(false)
const form = useTemplateRef('form')
const templateHtmlEditor = useTemplateRef<{ insertText: (snippet: string) => void }>('templateHtmlEditor')

function insertTemplateToken(key: string) {
  const snippet = '{{' + key + '}}'
  if (templateHtmlEditor.value) {
    templateHtmlEditor.value.insertText(snippet)
  } else {
    state.html = state.html ? `${state.html}\n${snippet}` : snippet
  }
}

const isTopicInvitation = computed(() => state.kind === 'topic-invitation')
const canChangeKind = computed(() => isNew || Boolean(state.builtInStarter))
const activeVisualStyleRecord = computed(() => resolveStyleRecord(state.visualStyleId, state.visualStyle))
const standardHtml = computed(() => activeVisualStyleRecord.value?.html ?? defaultLayout(state.visualStyle))
const sample = computed(() => state.copy[language.value])
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const currentSnapshot = computed(() =>
  JSON.stringify({
    name: state.name,
    kind: state.kind,
    defaultFor: state.defaultFor,
    visualStyleId: state.visualStyleId,
    copy: state.copy,
    html: state.html
  })
)
const dirty = computed(() => isNew || Boolean(duplicateId) || currentSnapshot.value !== savedSnapshot.value)

watch(
  () => [state.name, state.kind, state.defaultFor, state.copy, state.html],
  () => {
    if (!conflict.value) {
      problem.value = ''
    }
  },
  { deep: true, flush: 'sync' }
)

function kindLabel(kind: EmailKind) {
  return t(
    kind === 'appointment'
      ? 'marketing.templates.usedForAppointment'
      : kind === 'topic-invitation'
        ? 'marketing.templates.usedForInvitation'
        : 'marketing.templates.usedForMarketing'
  )
}

function styleLabel(style: LetterTemplate) {
  return t(
    style === 'download'
      ? 'marketing.templates.styleCover'
      : style === 'appointment'
        ? 'marketing.templates.styleSimple'
        : 'marketing.templates.styleBanner'
  )
}

function defaultLabel(role: LetterTemplate) {
  return t(
    role === 'download'
      ? 'marketing.templates.defaultBadgeDownload'
      : role === 'appointment'
        ? 'marketing.templates.defaultBadgeAppointment'
        : 'marketing.templates.defaultBadgeMailing'
  )
}

const activeStyleLabel = computed(() =>
  activeVisualStyleRecord.value ? visualStyleDisplayName(activeVisualStyleRecord.value) : styleLabel(state.visualStyle)
)

const visualStyleOptions = computed(() =>
  visualStyles.value.length
    ? visualStyles.value.map((item) => ({ value: item.id, label: visualStyleDisplayName(item) }))
    : [
        { value: 'builtin:newsletter', label: t('marketing.templates.styleBanner') },
        { value: 'builtin:download', label: t('marketing.templates.styleCover') },
        { value: 'builtin:appointment', label: t('marketing.templates.styleSimple') }
      ]
)

const detailSubtitle = computed(() => {
  if (isNew) {
    return undefined
  }
  const parts = [kindLabel(state.kind)]
  if (!isTopicInvitation.value) {
    parts.push(activeStyleLabel.value)
  }
  if (state.defaultFor) {
    parts.push(defaultLabel(state.defaultFor))
  }
  return parts.join(' · ')
})

const hasCustomHtml = computed(() => !isTopicInvitation.value && state.html.trim() !== standardHtml.value.trim())

function changeKind(next: EmailKind) {
  if (next === state.kind) {
    return
  }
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
  const nextRole: LetterTemplate = next === 'appointment' ? 'appointment' : 'newsletter'
  const matched = resolveStyleRecord(undefined, nextRole)
  setVisualStyleById(matched?.id ?? `builtin:${nextRole}`)
}

function setVisualStyleById(styleId: string) {
  const previousDefault = standardHtml.value.trim()
  const matched = visualStyles.value.find((item) => item.id === styleId)
  const nextBaseLayout: LetterTemplate =
    matched?.baseLayout ??
    (styleId === 'builtin:download' ? 'download' : styleId === 'builtin:appointment' ? 'appointment' : 'newsletter')
  state.visualStyleId = styleId
  state.visualStyle = nextBaseLayout
  for (const lang of ['en', 'nl'] as const) {
    const letter = state.copy[lang]
    state.copy[lang] = {
      ...letter,
      design: { ...letter.design, template: nextBaseLayout, visualStyleId: styleId }
    }
  }
  if (state.html.trim() === previousDefault) {
    state.html = matched?.html ?? defaultLayout(nextBaseLayout)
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
  const issue = validateLayoutHtml(
    state.html,
    activeVisualStyleRecord.value?.fields.map((field) => field.key)
  )
  return issue ? formatHtmlIssue({ code: issue === 'tooLong' ? 'too_big' : 'custom', message: issue }) : undefined
})

const formState = computed(() => ({
  name: state.name,
  kind: state.kind,
  copy: state.copy,
  html: isTopicInvitation.value ? null : state.html.trim() === standardHtml.value.trim() ? null : state.html,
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

async function cancelEditing() {
  if (isNew || duplicateId) {
    await navigateTo(backTo.value)
    return
  }
  const restored = buildStateFromSource(loaded.value ?? null)
  Object.assign(state, restored)
  showHtml.value = false
  problem.value = ''
  conflict.value = false
  await navigateTo(editLocation(false))
}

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
    await refreshTemplateCaches()
    loaded.value = saved
    state.name = saved.name
    state.kind = saved.kind
    state.revision = saved.revision
    state.builtInStarter = undefined
    state.defaultFor = saved.defaultFor
    state.visualStyle = templateVisualStyle(saved)
    state.visualStyleId =
      saved.copy.en.design?.visualStyleId ??
      saved.copy.nl.design?.visualStyleId ??
      resolveStyleRecord(undefined, state.visualStyle)?.id ??
      `builtin:${state.visualStyle}`
    state.copy = structuredClone(toRaw(saved.copy))
    state.html = saved.html ?? standardHtml.value
    savedSnapshot.value = JSON.stringify({
      name: state.name,
      kind: state.kind,
      defaultFor: state.defaultFor,
      visualStyleId: state.visualStyleId,
      copy: state.copy,
      html: state.html
    })
    showHtml.value = false
    toast.add({ title: t('marketing.layouts.saved'), color: 'success' })
    if (isNew || duplicateId || starterRole) {
      await navigateTo(
        {
          path: '/admin/marketing/templates/' + encodeURIComponent(saved.id),
          query: backTo.value !== listPath ? { returnTo: backTo.value } : undefined
        },
        { replace: true }
      )
    } else {
      await navigateTo(editLocation(false), { replace: true })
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

const archiveOpen = ref(false)
const archiveBusy = ref(false)
const restoreBusy = ref(false)
const deleteOpen = ref(false)
const deleteBusy = ref(false)

async function refreshTemplateCaches() {
  await Promise.all([
    refreshNuxtData('marketing:templates:' + activeOrganizationId.value + ':active'),
    refreshNuxtData('marketing:templates:' + activeOrganizationId.value + ':archived'),
    refreshNuxtData('marketing:templates:' + activeOrganizationId.value),
    refreshNuxtData('marketing:email-options')
  ])
}

async function confirmArchive() {
  if (archiveBusy.value || isNew || isArchived.value) {
    return
  }
  archiveBusy.value = true
  problem.value = ''
  try {
    await api.archiveTemplate(rawId)
    archiveOpen.value = false
    await refreshTemplateCaches()
    toast.add({ title: t('marketing.templates.archived'), color: 'success' })
    await navigateTo(backTo.value, { replace: true })
  } catch {
    problem.value = t('marketing.saveFailed')
    archiveOpen.value = false
  } finally {
    archiveBusy.value = false
  }
}

async function restoreTemplate() {
  if (restoreBusy.value || isNew || !isArchived.value) {
    return
  }
  restoreBusy.value = true
  problem.value = ''
  try {
    const restored = await api.restoreTemplate(rawId)
    loaded.value = restored
    state.revision = restored.revision
    await refreshTemplateCaches()
    toast.add({ title: t('marketing.templates.restored'), color: 'success' })
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    problem.value = t(code === 'DUPLICATE_NAME' ? 'marketing.duplicateEmail' : 'marketing.saveFailed')
  } finally {
    restoreBusy.value = false
  }
}

async function confirmDelete() {
  if (deleteBusy.value || isNew) {
    return
  }
  deleteBusy.value = true
  problem.value = ''
  try {
    await api.deleteTemplate(rawId)
    deleteOpen.value = false
    await refreshTemplateCaches()
    toast.add({ title: t('marketing.templates.deleted'), color: 'success' })
    await navigateTo(backTo.value, { replace: true })
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    problem.value = t(code === 'TEMPLATE_IN_USE' ? 'marketing.templates.inUse' : 'marketing.saveFailed')
    deleteOpen.value = false
  } finally {
    deleteBusy.value = false
  }
}

const detailMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t('marketing.templates.duplicate'),
      icon: 'i-lucide-copy',
      to: '/admin/marketing/templates/new?duplicate=' + encodeURIComponent(rawId)
    }
  ],
  [
    {
      label: t('marketing.templates.archive'),
      icon: 'i-lucide-archive',
      onSelect: () => {
        archiveOpen.value = true
      }
    },
    {
      label: t('marketing.templates.delete'),
      icon: 'i-lucide-trash-2',
      color: 'error',
      onSelect: () => {
        deleteOpen.value = true
      }
    }
  ]
])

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
async function showTopicPreview(showValidationErrors = true) {
  const parsed = marketingEmailPreviewSchema.safeParse({
    ...topicFields.value,
    kind: 'topic-invitation',
    locale: language.value
  })
  if (!parsed.success) {
    topicPreview.value = undefined
    if (showValidationErrors) {
      form.value?.setErrors(
        parsed.error.issues.map((issue) => ({
          name: ['copy', language.value, ...issue.path].join('.'),
          message: t(
            issue.message === 'invalidEmailTemplate' ? 'marketing.invalidEmailTemplate' : 'products.validation.format'
          )
        }))
      )
    }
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

watch(
  [editing, language, isTopicInvitation],
  ([isEditing, , isInvitation]) => {
    if (!isEditing && isInvitation && !loadError.value) {
      void showTopicPreview(false)
    }
  },
  { immediate: true }
)
</script>

<template>
  <ProductsShell
    :title="state.name || t('marketing.templates.new')"
    :subtitle="detailSubtitle"
    icon="i-lucide-panels-top-left"
    stack-actions
  >
    <template #back>
      <UButton :to="backTo" icon="i-lucide-arrow-left" color="neutral" variant="link" class="w-fit px-0">
        {{ t('marketing.backToList', { list: t('marketing.letters.templates') }) }}
      </UButton>
    </template>

    <template v-if="!loadError" #actions>
      <template v-if="isArchived">
        <UButton icon="i-lucide-archive-restore" :loading="restoreBusy" @click="restoreTemplate">
          {{ t('marketing.templates.restore') }}
        </UButton>
        <UButton color="error" variant="outline" icon="i-lucide-trash-2" @click="deleteOpen = true">
          {{ t('marketing.templates.delete') }}
        </UButton>
      </template>
      <template v-else-if="!editing">
        <UButton :to="editLocation(true)" icon="i-lucide-pencil">
          {{ t('marketing.templates.edit') }}
        </UButton>
        <UDropdownMenu :items="detailMenuItems" :content="{ align: 'end' }">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-ellipsis-vertical"
            :aria-label="t('marketing.workflowLifecycle.actions')"
          />
        </UDropdownMenu>
      </template>
      <UButton v-else color="neutral" variant="outline" :disabled="busy" @click="cancelEditing">
        {{ t('marketing.cancel') }}
      </UButton>
    </template>

    <MarketingAlert v-if="loadError" color="error" :title="t('marketing.loadFailed')" />

    <div v-else-if="!editing" class="space-y-4">
      <MarketingAlert v-if="isArchived" color="warning" :title="t('marketing.templates.archivedNotice')" />
      <MarketingAlert v-if="problem" color="error" :title="problem" />

      <UCard>
        <dl class="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt class="text-muted">{{ t('marketing.templates.usedFor') }}</dt>
            <dd class="mt-1 font-medium">{{ kindLabel(state.kind) }}</dd>
          </div>
          <div v-if="!isTopicInvitation">
            <dt class="text-muted">{{ t('marketing.templates.visualStyle') }}</dt>
            <dd class="mt-1 font-medium">
              <NuxtLink
                v-if="activeVisualStyleRecord"
                :to="'/admin/marketing/visual-styles/' + encodeURIComponent(activeVisualStyleRecord.id)"
                class="text-primary hover:underline"
                >{{ activeStyleLabel }}</NuxtLink
              >
              <span v-else>{{ activeStyleLabel }}</span>
            </dd>
          </div>
          <div v-if="!isTopicInvitation">
            <dt class="text-muted">{{ t('marketing.templates.defaultFor') }}</dt>
            <dd class="mt-1 font-medium">
              {{ state.defaultFor ? defaultLabel(state.defaultFor) : t('marketing.templates.noDefault') }}
            </dd>
          </div>
          <div>
            <dt class="text-muted">{{ t('marketing.letters.template') }}</dt>
            <dd class="mt-1 font-medium">
              {{
                hasCustomHtml
                  ? t('marketing.templates.customHtml')
                  : state.builtInStarter
                    ? t('marketing.templates.starter')
                    : t('marketing.layouts.standard')
              }}
            </dd>
          </div>
        </dl>
      </UCard>

      <UCard>
        <div class="space-y-4">
          <UTabs
            v-model="language"
            :items="portalLanguages"
            :aria-label="t('marketing.studio.language')"
            variant="link"
            :content="false"
            :ui="{ list: 'justify-start', trigger: 'grow-0' }"
          />

          <template v-if="isTopicInvitation">
            <USkeleton v-if="topicPreviewPending" class="h-48" />
            <MarketingAlert v-else-if="topicPreviewFailure" color="error" :title="t('marketing.loadFailed')" />
            <MarketingEmailMessage v-else-if="topicPreview" :message="topicPreview" :document-language="language" />
            <p v-else class="text-sm text-muted">{{ t('marketing.translationMissing') }}</p>
          </template>

          <MarketingLetter
            v-else
            :key="state.visualStyleId + state.kind + language"
            :copy="sample"
            :language="language"
            :file-ids="state.visualStyle === 'download' ? (sample.design?.files ?? []).map((f) => f.id) : undefined"
            :appointment="state.kind === 'appointment'"
            :template-html="hasCustomHtml ? state.html : undefined"
          />
        </div>
      </UCard>
    </div>

    <div v-else :class="isTopicInvitation ? 'mx-auto max-w-4xl' : 'grid items-start gap-5 xl:grid-cols-2'">
      <UCard class="min-w-0">
        <UForm
          ref="form"
          novalidate
          :schema="schema"
          :state="formState"
          class="space-y-4"
          @submit="save"
          @error="reportFormError"
        >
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
              :model-value="state.visualStyleId"
              :aria-label="t('marketing.templates.visualStyle')"
              class="w-48 shrink-0"
              :items="visualStyleOptions"
              @update:model-value="setVisualStyleById(String($event))"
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
              @click="showTopicPreview(true)"
              >{{ t('marketing.previewEmail') }}</UButton
            >
            <MarketingAlert v-if="topicPreviewFailure" color="error" :title="t('marketing.loadFailed')" />
            <MarketingEmailMessage v-if="topicPreview" :message="topicPreview" :document-language="language" />
          </template>

          <div v-else-if="!showHtml">
            <MarketingLetterStudio
              :key="language + state.visualStyleId + state.kind"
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
              <MarketingHtmlEditor ref="templateHtmlEditor" v-model="state.html" :disabled="busy" height="28rem" />
            </UFormField>
            <details class="rounded-md border border-default px-3 py-2 text-sm">
              <summary class="cursor-pointer font-medium">{{ t('marketing.layouts.placeholders') }}</summary>
              <p class="mt-2 text-muted">{{ requiredHelp }}</p>
              <p class="my-2 text-muted">{{ repeatHelp }}</p>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="field in layoutFields"
                  :key="field"
                  type="button"
                  class="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs hover:bg-accented"
                  @click="insertTemplateToken(field)"
                >
                  {{ token(field) }}
                </button>
              </div>
            </details>
          </template>

          <MarketingAlert v-if="problem" color="error" :title="problem" />

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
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
            <div class="ml-auto flex items-center gap-2">
              <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="cancelEditing">
                {{ t('marketing.cancel') }}
              </UButton>
              <UButton type="submit" icon="i-lucide-save" :disabled="!dirty || conflict" :loading="busy">
                {{ t('marketing.layouts.save') }}
              </UButton>
            </div>
          </div>
        </UForm>
      </UCard>

      <div v-if="!isTopicInvitation" class="min-w-0">
        <MarketingLetter
          :key="state.visualStyleId + state.kind"
          :copy="sample"
          :language="language"
          :file-ids="state.visualStyle === 'download' ? (sample.design?.files ?? []).map((f) => f.id) : undefined"
          :appointment="state.kind === 'appointment'"
          :template-html="hasCustomHtml ? state.html : undefined"
          :invalid-layout="!!htmlValidation"
        />
      </div>
    </div>

    <ConfirmationModal
      v-if="archiveOpen"
      v-model:open="archiveOpen"
      title="marketing.templates.archive"
      message="marketing.templates.archiveConfirm"
      :message-params="{ name: state.name }"
      confirm-text="marketing.templates.archive"
      @confirm="confirmArchive"
    />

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
  </ProductsShell>
</template>
