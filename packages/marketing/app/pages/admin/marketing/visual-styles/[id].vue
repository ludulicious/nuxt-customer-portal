<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { visualStyleFieldBadgeColor } from '../../../../../shared/badge-colors'
import { newLetterCopy, type LetterTemplate } from '../../../../../shared/letter-design'
import { defaultLayout, layoutFields, validateLayoutHtml } from '../../../../../shared/template-html'
import {
  builtInVisualStyleDefaults,
  defaultVisualStyleFields,
  slugifyVisualStyleFieldKey,
  visualStyleBuiltInRole,
  visualStyleSchema,
  type VisualStyle,
  type VisualStyleField,
  type VisualStyleFieldType
} from '../../../../../shared/visual-styles'
import { findVisualStyleTheme, type VisualStyleTheme } from '../../../../../shared/visual-style-themes'
import type { Locale } from '../../../../../shared/types'

definePageMeta({ key: (route) => route.path })

const api = useMarketing()
const route = useRoute()
const toast = useToast()
const { t, locale } = useI18n()
const { activeOrganizationId } = usePortalSession()

const rawId = decodeURIComponent(String(route.params.id))
const isNew = rawId === 'new'
const duplicateId = isNew && typeof route.query.duplicate === 'string' ? route.query.duplicate : ''
const themeId = isNew && typeof route.query.theme === 'string' ? route.query.theme : ''
const initialTheme = findVisualStyleTheme(themeId)
const builtInRole = visualStyleBuiltInRole(rawId)
const preferredLanguage = computed<Locale>(() => (locale.value === 'nl' ? 'nl' : 'en'))
const themesOpen = ref(false)

const listPath = '/admin/marketing/visual-styles'
const backTo = computed(() => {
  const value = route.query.returnTo
  return typeof value === 'string' && (value === listPath || value.startsWith(`${listPath}?`)) ? value : listPath
})

const { data: loaded, error: loadError } = await useAsyncData(
  'marketing:visual-style:' + activeOrganizationId.value + ':' + rawId + ':' + duplicateId,
  async (): Promise<VisualStyle | null> => {
    if (duplicateId) {
      return api.visualStyle(duplicateId)
    }
    if (isNew) {
      return null
    }
    return api.visualStyle(rawId)
  }
)

const isArchived = computed(() => Boolean(loaded.value?.archivedAt))
const editing = computed(() => !isArchived.value && (isNew || Boolean(duplicateId) || route.query.edit === 'true'))
const editLocation = (edit: boolean) => ({
  path: route.path,
  query: edit ? { ...route.query, edit: 'true' } : { ...route.query, edit: undefined }
})

type EditableField = VisualStyleField & { _uid: string; _keyTouched?: boolean }
let fieldCounter = 0
const toEditableFields = (items: VisualStyleField[]): EditableField[] =>
  items.map((item) => ({
    ...item,
    defaultValue: item.defaultValue ?? null,
    _uid: `f-${++fieldCounter}`,
    _keyTouched: true
  }))

function buildStateFromSource(source: VisualStyle | null) {
  if (source) {
    const baseName =
      source.builtInRole && source.revision === 0
        ? builtInVisualStyleDefaults[source.builtInRole].name[preferredLanguage.value]
        : source.name
    const baseDesc =
      source.builtInRole && source.revision === 0
        ? builtInVisualStyleDefaults[source.builtInRole].description[preferredLanguage.value]
        : source.description
    return {
      name: duplicateId ? `${baseName} (${t('marketing.templates.copySuffix')})` : baseName,
      description: baseDesc,
      baseLayout: source.baseLayout,
      html: source.html,
      accent: source.accent,
      signature: source.signature,
      fields: toEditableFields(source.fields),
      revision: duplicateId || source.revision === 0 ? 0 : source.revision
    }
  }
  if (initialTheme) {
    const lang = preferredLanguage.value
    return {
      name: initialTheme.name[lang],
      description: initialTheme.description[lang],
      baseLayout: initialTheme.baseLayout,
      html: initialTheme.html,
      accent: null as string | null,
      signature: '',
      fields: toEditableFields(initialTheme.fields[lang]),
      revision: 0
    }
  }
  return {
    name: '',
    description: '',
    baseLayout: 'newsletter' as LetterTemplate,
    html: defaultLayout('newsletter'),
    accent: null as string | null,
    signature: '',
    fields: toEditableFields(defaultVisualStyleFields('newsletter')),
    revision: 0
  }
}

const init = buildStateFromSource(loaded.value ?? null)
const state = reactive({
  name: init.name,
  description: init.description,
  baseLayout: init.baseLayout,
  html: init.html,
  accent: init.accent,
  signature: init.signature,
  fields: init.fields,
  revision: init.revision
})

const cleanFields = computed<VisualStyleField[]>(() =>
  state.fields.map(({ key, type, label, defaultValue }) => ({
    key: key.trim(),
    type,
    label: label.trim(),
    defaultValue: defaultValue?.trim() || null
  }))
)

const snapshot = () =>
  JSON.stringify({
    name: state.name,
    description: state.description,
    html: state.html,
    fields: cleanFields.value
  })
const savedSnapshot = ref(snapshot())
const dirty = computed(() => isNew || Boolean(duplicateId) || snapshot() !== savedSnapshot.value)

const language = ref<Locale>(preferredLanguage.value)
const busy = ref(false)
const problem = ref('')
const conflict = ref(false)
const htmlEditor = useTemplateRef<{ insertText: (snippet: string) => void }>('htmlEditor')

watch(
  () => [state.name, state.description, state.html, state.fields],
  () => {
    if (!conflict.value) {
      problem.value = ''
    }
  },
  { deep: true, flush: 'sync' }
)

const fieldTypeOptions = computed(() => [
  { value: 'text' as VisualStyleFieldType, label: t('marketing.visualStyles.types.text') },
  { value: 'image' as VisualStyleFieldType, label: t('marketing.visualStyles.types.image') },
  { value: 'color' as VisualStyleFieldType, label: t('marketing.visualStyles.types.color') }
])

function fieldTypeLabel(type: VisualStyleFieldType) {
  return t(`marketing.visualStyles.types.${type}`)
}

function fieldTypeIcon(type: VisualStyleFieldType) {
  return type === 'image' ? 'i-lucide-image' : type === 'color' ? 'i-lucide-palette' : 'i-lucide-type'
}

// Drag-and-drop field reordering (matching media library & workflow editor)
const fieldList = useTemplateRef<HTMLElement>('fieldList')
const fieldIds = computed(() => state.fields.map((f) => f._uid))
const fieldsById = computed(() => new Map(state.fields.map((field, index) => [field._uid, { field, index }])))
const dragDisabled = computed(() => busy.value || state.fields.length < 2)
const { draggedId, orderedIds, start, over, finish, cancel } = useDragOrder({
  ids: fieldIds,
  disabled: dragDisabled,
  container: fieldList,
  selector: '[data-style-field]'
})
const displayedFields = computed(() =>
  orderedIds.value.map((id) => fieldsById.value.get(id)).filter((entry): entry is NonNullable<typeof entry> => !!entry)
)

function dropField() {
  const nextOrder = finish()
  if (!nextOrder) {
    return
  }
  const byId = new Map(state.fields.map((field) => [field._uid, field]))
  state.fields = nextOrder.ids.map((id) => byId.get(id)!).filter(Boolean)
}

function moveFieldByKey(index: number, delta: -1 | 1, event: KeyboardEvent) {
  if (dragDisabled.value || draggedId.value) {
    return
  }
  const target = index + delta
  if (target < 0 || target >= state.fields.length) {
    return
  }
  const [item] = state.fields.splice(index, 1)
  state.fields.splice(target, 0, item!)
  const button = event.currentTarget as HTMLElement | null
  void nextTick(() => button?.focus())
}

function addField() {
  state.fields.push({
    _uid: `f-${++fieldCounter}`,
    _keyTouched: false,
    key: '',
    type: 'text',
    label: '',
    defaultValue: null
  })
}

function onFieldLabelInput(field: EditableField, value: string) {
  field.label = value
  if (!field._keyTouched) {
    field.key = slugifyVisualStyleFieldKey(value)
  }
}

function onFieldKeyInput(field: EditableField, value: string) {
  field._keyTouched = true
  field.key = value
}

function onFieldTypeChange(field: EditableField, next: VisualStyleFieldType) {
  if (field.type !== next) {
    field.type = next
    field.defaultValue = null
  }
}

function removeField(uid: string) {
  const index = state.fields.findIndex((item) => item._uid === uid)
  if (index !== -1) {
    state.fields.splice(index, 1)
  }
}

function insertToken(key: string) {
  const snippet = '{{' + key + '}}'
  if (htmlEditor.value) {
    htmlEditor.value.insertText(snippet)
  } else {
    state.html = state.html ? `${state.html}\n${snippet}` : snippet
  }
}

function applyTheme(theme: VisualStyleTheme) {
  const lang = preferredLanguage.value
  if (isNew || !state.name.trim()) {
    state.name = theme.name[lang]
  }
  if (isNew || !state.description.trim()) {
    state.description = theme.description[lang]
  }
  state.baseLayout = theme.baseLayout
  state.html = theme.html
  state.fields = toEditableFields(theme.fields[lang])
  themesOpen.value = false
  toast.add({
    title: t('marketing.visualStyles.themes.applied', { name: theme.name[lang] }),
    color: 'success'
  })
}

const standardHtml = computed(() => defaultLayout(state.baseLayout))

function formatHtmlIssue(issue: string) {
  if (issue === 'tooLong') {
    return t('marketing.layouts.tooLong')
  }
  if (issue.startsWith('missing:')) {
    return t('marketing.layouts.missing', { token: '{{' + issue.slice(8) + '}}' })
  }
  if (issue === 'missingActionUrl') {
    return t('marketing.layouts.missingActionUrl', { token: '{{action_url}}' })
  }
  const unknown = issue.match(/^Unknown .* placeholder: (\w+)$/)
  if (unknown) {
    return t('marketing.layouts.unknown', { token: '{{' + unknown[1] + '}}' })
  }
  return t('marketing.layouts.invalid')
}

const htmlValidation = computed(() => {
  const issue = validateLayoutHtml(state.html, cleanFields.value.map((field) => field.key).filter(Boolean))
  return issue ? formatHtmlIssue(issue) : undefined
})

const formState = computed(() => ({
  name: state.name,
  description: state.description,
  baseLayout: state.baseLayout,
  html: state.html,
  accent: state.accent,
  signature: state.signature,
  fields: cleanFields.value,
  revision: state.revision || undefined
}))

const schema = useProductFormSchema(visualStyleSchema, (issue) => {
  if (issue.path[0] === 'html') {
    return formatHtmlIssue(issue.message)
  }
  if (issue.message === 'duplicateFieldKey') {
    return t('marketing.visualStyles.duplicateFieldKey')
  }
})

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

const customFieldKeys = computed(() =>
  cleanFields.value
    .map((field) => field.key)
    .filter((key) => Boolean(key) && !(layoutFields as readonly string[]).includes(key))
)

const sampleCopy = computed(() => {
  const base = newLetterCopy(state.baseLayout, language.value)
  return {
    ...base,
    design: {
      ...base.design,
      template: state.baseLayout
    }
  }
})

const previewVisualStyle = computed(() => ({
  html: state.html,
  accent: state.accent,
  signature: state.signature,
  baseLayout: state.baseLayout,
  fields: cleanFields.value.filter((f) => f.key && f.label)
}))

async function refreshStyleCaches() {
  await Promise.all([
    refreshNuxtData('marketing:visual-styles:' + activeOrganizationId.value + ':active'),
    refreshNuxtData('marketing:visual-styles:' + activeOrganizationId.value + ':archived')
  ])
}

async function cancelEditing() {
  if (isNew || duplicateId) {
    await navigateTo(backTo.value)
    return
  }
  const restored = buildStateFromSource(loaded.value ?? null)
  state.name = restored.name
  state.description = restored.description
  state.baseLayout = restored.baseLayout
  state.html = restored.html
  state.accent = restored.accent
  state.signature = restored.signature
  state.fields = restored.fields
  state.revision = restored.revision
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
    const saved =
      isNew || duplicateId
        ? await api.createVisualStyle(formState.value)
        : await api.updateVisualStyle(rawId, { ...formState.value, revision: state.revision || undefined })
    await refreshStyleCaches()
    loaded.value = saved
    state.name = saved.name
    state.description = saved.description
    state.baseLayout = saved.baseLayout
    state.html = saved.html
    state.accent = saved.accent
    state.signature = saved.signature
    state.fields = toEditableFields(saved.fields)
    state.revision = saved.revision
    savedSnapshot.value = snapshot()
    toast.add({ title: t('marketing.visualStyles.saved'), color: 'success' })
    if (isNew || duplicateId || builtInRole) {
      await navigateTo(
        {
          path: '/admin/marketing/visual-styles/' + encodeURIComponent(saved.id),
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

async function confirmArchive() {
  if (archiveBusy.value || isNew || isArchived.value) {
    return
  }
  archiveBusy.value = true
  problem.value = ''
  try {
    await api.archiveVisualStyle(rawId)
    archiveOpen.value = false
    await refreshStyleCaches()
    toast.add({ title: t('marketing.visualStyles.archived'), color: 'success' })
    await navigateTo(backTo.value, { replace: true })
  } catch {
    problem.value = t('marketing.saveFailed')
    archiveOpen.value = false
  } finally {
    archiveBusy.value = false
  }
}

async function restoreStyle() {
  if (restoreBusy.value || isNew || !isArchived.value) {
    return
  }
  restoreBusy.value = true
  problem.value = ''
  try {
    const restored = await api.restoreVisualStyle(rawId)
    loaded.value = restored
    state.revision = restored.revision
    await refreshStyleCaches()
    toast.add({ title: t('marketing.visualStyles.restored'), color: 'success' })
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
    await api.deleteVisualStyle(rawId)
    deleteOpen.value = false
    await refreshStyleCaches()
    toast.add({ title: t('marketing.visualStyles.deleted'), color: 'success' })
    await navigateTo(backTo.value, { replace: true })
  } catch {
    problem.value = t('marketing.saveFailed')
    deleteOpen.value = false
  } finally {
    deleteBusy.value = false
  }
}

const detailMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t('marketing.visualStyles.duplicate'),
      icon: 'i-lucide-copy',
      to: '/admin/marketing/visual-styles/new?duplicate=' + encodeURIComponent(rawId)
    }
  ],
  [
    {
      label: t('marketing.visualStyles.archive'),
      icon: 'i-lucide-archive',
      onSelect: () => {
        archiveOpen.value = true
      }
    },
    {
      label: t('marketing.visualStyles.delete'),
      icon: 'i-lucide-trash-2',
      color: 'error',
      onSelect: () => {
        deleteOpen.value = true
      }
    }
  ]
])
</script>

<template>
  <ProductsShell
    :title="state.name || t('marketing.visualStyles.new')"
    :subtitle="state.description || undefined"
    icon="i-lucide-palette"
    stack-actions
  >
    <template #back>
      <UButton :to="backTo" icon="i-lucide-arrow-left" color="neutral" variant="link" class="w-fit px-0">
        {{ t('marketing.backToList', { list: t('marketing.visualStyles.title') }) }}
      </UButton>
    </template>

    <template v-if="!loadError" #actions>
      <template v-if="isArchived">
        <UButton icon="i-lucide-archive-restore" :loading="restoreBusy" @click="restoreStyle">
          {{ t('marketing.visualStyles.restore') }}
        </UButton>
        <UButton color="error" variant="outline" icon="i-lucide-trash-2" @click="deleteOpen = true">
          {{ t('marketing.visualStyles.delete') }}
        </UButton>
      </template>
      <template v-else-if="!editing">
        <UButton :to="editLocation(true)" icon="i-lucide-pencil">
          {{ t('marketing.visualStyles.edit') }}
        </UButton>
        <UDropdownMenu :items="detailMenuItems" :content="{ align: 'end' }">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-ellipsis-vertical"
            :aria-label="t('marketing.visualStyles.title')"
          />
        </UDropdownMenu>
      </template>
      <template v-else>
        <UButton
          type="button"
          color="primary"
          variant="soft"
          icon="i-lucide-sparkles"
          :disabled="busy"
          @click="themesOpen = true"
        >
          {{ t('marketing.visualStyles.themes.startFromTheme') }}
        </UButton>
        <UButton color="neutral" variant="outline" :disabled="busy" @click="cancelEditing">
          {{ t('marketing.cancel') }}
        </UButton>
      </template>
    </template>

    <MarketingAlert v-if="loadError" color="error" :title="t('marketing.loadFailed')" />

    <div v-else-if="!editing" class="space-y-4">
      <MarketingAlert v-if="isArchived" color="warning" :title="t('marketing.visualStyles.archivedNotice')" />
      <MarketingAlert v-if="problem" color="error" :title="problem" />

      <UCard>
        <p class="mb-2.5 text-sm font-medium">{{ t('marketing.visualStyles.fields') }}</p>
        <div v-if="cleanFields.length" class="flex flex-wrap gap-2">
          <UBadge
            v-for="field in cleanFields"
            :key="field.key"
            :color="visualStyleFieldBadgeColor(field.type)"
            variant="subtle"
            :icon="fieldTypeIcon(field.type)"
          >
            {{ field.label }} · {{ fieldTypeLabel(field.type) }} ({{ token(field.key) }})
          </UBadge>
        </div>
        <p v-else class="text-sm text-muted">{{ t('marketing.visualStyles.noFields') }}</p>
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
          <MarketingLetter
            :key="state.baseLayout + language"
            :copy="sampleCopy"
            :language="language"
            :visual-style="previewVisualStyle"
          />
        </div>
      </UCard>
    </div>

    <div v-else class="grid items-start gap-6 2xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <UCard class="min-w-0">
        <UForm novalidate :schema="schema" :state="formState" class="space-y-6" @submit="save">
          <div class="grid gap-4 md:grid-cols-2">
            <UFormField name="name" :label="t('marketing.name')" required>
              <UInput v-model="state.name" class="w-full" />
            </UFormField>
            <UFormField name="description" :label="t('marketing.visualStyles.description')">
              <UInput v-model="state.description" class="w-full" />
            </UFormField>
          </div>

          <div class="space-y-3 border-t border-default pt-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold">{{ t('marketing.visualStyles.fields') }}</h3>
                <p class="text-xs text-muted">{{ t('marketing.visualStyles.fieldsHelp') }}</p>
              </div>
              <UButton type="button" size="sm" color="neutral" variant="outline" icon="i-lucide-plus" @click="addField">
                {{ t('marketing.visualStyles.addField') }}
              </UButton>
            </div>

            <div
              v-if="displayedFields.length"
              ref="fieldList"
              class="space-y-3"
              @dragenter="over"
              @dragover="over"
              @drop.prevent.stop="dropField"
            >
              <div
                v-for="{ field, index } in displayedFields"
                :key="field._uid"
                :data-style-field="field._uid"
                :draggable="!dragDisabled"
                :class="{ 'products-sort-slot': draggedId === field._uid }"
                class="space-y-3.5 rounded-xl border border-default bg-elevated/25 p-4 transition-colors"
                @dragstart.self="start($event, field._uid)"
                @dragend="cancel"
              >
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-default/60 pb-2.5">
                  <div class="flex min-w-0 items-center gap-2">
                    <button
                      v-if="state.fields.length > 1"
                      type="button"
                      :disabled="dragDisabled"
                      class="grid size-8 shrink-0 cursor-grab place-items-center rounded text-muted hover:text-default focus-visible:outline-2 focus-visible:outline-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
                      :aria-label="field.label || t('marketing.visualStyles.fieldLabel')"
                      aria-keyshortcuts="ArrowUp ArrowDown"
                      @keydown.esc.stop.prevent="cancel"
                      @keydown.up.prevent="moveFieldByKey(index, -1, $event)"
                      @keydown.down.prevent="moveFieldByKey(index, 1, $event)"
                    >
                      <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
                    </button>
                    <UIcon :name="fieldTypeIcon(field.type)" class="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span class="truncate text-sm font-medium">{{
                      field.label.trim() || t('marketing.visualStyles.fieldLabel')
                    }}</span>
                  </div>
                  <div class="flex shrink-0 items-center gap-1.5">
                    <UButton
                      v-if="field.key.trim()"
                      type="button"
                      size="xs"
                      color="neutral"
                      variant="soft"
                      icon="i-lucide-code-xml"
                      :title="t('marketing.visualStyles.insertPlaceholder')"
                      @click="insertToken(field.key.trim())"
                    >
                      {{ token(field.key.trim()) }}
                    </UButton>
                    <UButton
                      type="button"
                      size="xs"
                      color="error"
                      variant="ghost"
                      icon="i-lucide-trash-2"
                      :aria-label="t('marketing.remove')"
                      @click="removeField(field._uid)"
                    />
                  </div>
                </div>

                <div class="grid gap-3 sm:grid-cols-2">
                  <UFormField :name="`fields.${index}.label`" :label="t('marketing.visualStyles.fieldLabel')" required>
                    <UInput
                      :model-value="field.label"
                      class="w-full"
                      @update:model-value="onFieldLabelInput(field, String($event))"
                    />
                  </UFormField>
                  <UFormField :name="`fields.${index}.type`" :label="t('marketing.visualStyles.fieldType')">
                    <USelect
                      :model-value="field.type"
                      :items="fieldTypeOptions"
                      class="w-full"
                      @update:model-value="onFieldTypeChange(field, $event as VisualStyleFieldType)"
                    />
                  </UFormField>
                  <UFormField :name="`fields.${index}.key`" :label="t('marketing.visualStyles.fieldKey')" required>
                    <UInput
                      :model-value="field.key"
                      class="w-full"
                      :ui="{ base: 'font-mono text-xs' }"
                      @update:model-value="onFieldKeyInput(field, String($event))"
                    />
                  </UFormField>
                  <UFormField
                    :name="`fields.${index}.defaultValue`"
                    :label="t('marketing.visualStyles.fieldDefault')"
                    :class="field.type === 'image' ? 'sm:col-span-2' : ''"
                  >
                    <MarketingArtwork
                      v-if="field.type === 'image'"
                      :model-value="field.defaultValue ?? null"
                      :label="t('marketing.letters.chooseImage')"
                      @update:model-value="field.defaultValue = $event ?? null"
                    />
                    <div v-else-if="field.type === 'color'" class="flex items-center gap-2">
                      <UInput
                        type="color"
                        class="w-16"
                        :ui="{ base: 'h-9 cursor-pointer p-1' }"
                        :model-value="field.defaultValue || '#534369'"
                        @update:model-value="field.defaultValue = String($event)"
                      />
                      <span class="font-mono text-xs text-muted">{{
                        field.defaultValue || t('marketing.visualStyles.portalColour')
                      }}</span>
                      <UButton
                        v-if="field.defaultValue"
                        type="button"
                        variant="link"
                        size="xs"
                        @click="field.defaultValue = null"
                      >
                        {{ t('marketing.letters.useBrand') }}
                      </UButton>
                    </div>
                    <UInput
                      v-else
                      :model-value="field.defaultValue ?? ''"
                      class="w-full"
                      @update:model-value="field.defaultValue = String($event)"
                    />
                  </UFormField>
                </div>
              </div>
            </div>
            <p v-else class="rounded-lg border border-dashed border-default p-4 text-sm text-muted">
              {{ t('marketing.visualStyles.noFields') }}
            </p>
          </div>

          <div class="space-y-3 border-t border-default pt-5">
            <UFormField name="html" :label="t('marketing.layouts.html')" :error="htmlValidation" required>
              <MarketingHtmlEditor ref="htmlEditor" v-model="state.html" :disabled="busy" height="28rem" />
            </UFormField>
            <details class="rounded-md border border-default px-3 py-2 text-sm">
              <summary class="cursor-pointer font-medium">{{ t('marketing.layouts.placeholders') }}</summary>
              <p class="mt-2 text-muted">{{ requiredHelp }}</p>
              <p class="my-2 text-muted">{{ repeatHelp }}</p>
              <div v-if="customFieldKeys.length" class="mb-2 flex flex-wrap gap-1.5">
                <button
                  v-for="key in customFieldKeys"
                  :key="key"
                  type="button"
                  class="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs text-primary hover:bg-primary/20"
                  @click="insertToken(key)"
                >
                  {{ token(key) }}
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="field in layoutFields"
                  :key="field"
                  type="button"
                  class="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs hover:bg-accented"
                  @click="insertToken(field)"
                >
                  {{ token(field) }}
                </button>
              </div>
            </details>
          </div>

          <MarketingAlert v-if="problem" color="error" :title="problem" />

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              icon="i-lucide-rotate-ccw"
              :disabled="busy || state.html === standardHtml"
              @click="state.html = standardHtml"
            >
              {{ t('marketing.layouts.restore') }}
            </UButton>
            <div class="ml-auto flex items-center gap-2">
              <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="cancelEditing">
                {{ t('marketing.cancel') }}
              </UButton>
              <UButton type="submit" icon="i-lucide-save" :disabled="!dirty || conflict" :loading="busy">
                {{ t('marketing.visualStyles.save') }}
              </UButton>
            </div>
          </div>
        </UForm>
      </UCard>

      <div class="min-w-0 space-y-3 2xl:sticky 2xl:top-4">
        <UTabs
          v-model="language"
          :items="portalLanguages"
          :aria-label="t('marketing.studio.language')"
          variant="link"
          :content="false"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
        <MarketingLetter
          :key="state.baseLayout + language"
          :copy="sampleCopy"
          :language="language"
          :visual-style="previewVisualStyle"
          :invalid-layout="!!htmlValidation"
        />
      </div>
    </div>

    <ConfirmationModal
      v-if="archiveOpen"
      v-model:open="archiveOpen"
      title="marketing.visualStyles.archive"
      message="marketing.visualStyles.archiveConfirm"
      :message-params="{ name: state.name }"
      confirm-text="marketing.visualStyles.archive"
      @confirm="confirmArchive"
    />

    <ConfirmationModal
      v-if="deleteOpen"
      v-model:open="deleteOpen"
      title="marketing.visualStyles.delete"
      message="marketing.visualStyles.deleteConfirm"
      :message-params="{ name: state.name }"
      confirm-text="marketing.visualStyles.delete"
      confirm-color="error"
      @confirm="confirmDelete"
    />

    <MarketingVisualStyleThemesModal
      v-if="themesOpen"
      v-model:open="themesOpen"
      mode="apply"
      :busy="busy"
      @apply="applyTheme"
    />
  </ProductsShell>
</template>
