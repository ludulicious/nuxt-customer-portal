<script setup lang="ts">
import { z } from 'zod'
import { defaultLayout, layoutHtmlSchema, layoutFields, type StoredLayout } from '../../shared/template-html'
import { letterTemplateSchema, newLetterCopy, type LetterTemplate } from '../../shared/letter-design'

defineProps<{ styleRevision: number }>()
const { t, locale } = useI18n()
const { activeOrganizationId } = usePortalSession()
const path = '/api/marketing/admin/template-html'
const route = useRoute()
const kinds = letterTemplateSchema.options
const selected = ref<LetterTemplate>(letterTemplateSchema.safeParse(route.query.template).data ?? 'download')
const labels = computed(() => ({
  download: t('marketing.letters.download'),
  newsletter: t('marketing.letters.newsletter'),
  appointment: t('marketing.letters.appointment')
}))
const load = () => $fetch<Partial<Record<LetterTemplate, StoredLayout>>, string>(path)
const { data, error, refresh } = await useAsyncData('marketing:html:' + activeOrganizationId.value, load)
function editState(kind: LetterTemplate) {
  const saved = data.value?.[kind] ?? { html: null, revision: 0 }
  return { saved, html: saved.html ?? defaultLayout(kind), busy: false, problem: '', conflict: false, justSaved: false }
}
const edits = reactive({
  download: editState('download'),
  newsletter: editState('newsletter'),
  appointment: editState('appointment')
})
const edit = computed(() => edits[selected.value])
const standard = computed(() => defaultLayout(selected.value))
const dirty = computed(() => edit.value.html !== (edit.value.saved.html ?? standard.value))
const language = computed(() => (locale.value === 'nl' ? 'nl' : 'en'))
const sample = computed(() => newLetterCopy(selected.value, language.value))
const schema = z.object({ html: layoutHtmlSchema })
const validation = computed(() => {
  const result = layoutHtmlSchema.safeParse(edit.value.html)
  if (result.success) {
    return undefined
  }
  const issue = result.error.issues[0]!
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
function change(source: string) {
  edit.value.html = source
  edit.value.justSaved = false
  if (!edit.value.conflict) {
    edit.value.problem = ''
  }
}
async function save() {
  const kind = selected.value,
    draft = edits[kind]
  if (draft.busy || draft.conflict || validation.value) {
    return
  }
  const source = draft.html.trim()
  draft.busy = true
  try {
    const saved = await $fetch<StoredLayout, string>(path, {
      method: 'PUT',
      body: { kind, revision: draft.saved.revision, html: source === defaultLayout(kind) ? null : source }
    })
    if (data.value) {
      data.value = { ...data.value, [kind]: saved }
    }
    draft.saved = saved
    draft.html = saved.html ?? defaultLayout(kind)
    draft.justSaved = true
    draft.problem = ''
  } catch (e) {
    draft.conflict = (e as { statusCode?: number }).statusCode === 409
    draft.problem = t(draft.conflict ? 'marketing.layouts.conflict' : 'marketing.saveFailed')
  } finally {
    draft.busy = false
  }
}
async function reloadSaved() {
  const kind = selected.value,
    draft = edits[kind]
  draft.busy = true
  try {
    await refresh()
    if (error.value) {
      throw error.value
    }
    Object.assign(draft, editState(kind))
  } catch {
    draft.problem = t('marketing.loadFailed')
  } finally {
    draft.busy = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <MarketingAlert v-if="error && !data" color="error" :title="t('marketing.loadFailed')" />
    <nav class="flex flex-wrap gap-2" :aria-label="t('marketing.letters.template')">
      <UButton
        v-for="kind in kinds"
        :key="kind"
        type="button"
        :variant="selected === kind ? 'solid' : 'outline'"
        :aria-pressed="selected === kind"
        @click="selected = kind"
        >{{ labels[kind] }}</UButton
      >
    </nav>
    <div v-if="data" class="grid items-start gap-5 xl:grid-cols-2">
      <UForm :key="selected" novalidate :schema="schema" :state="edit" class="mk-box min-w-0 space-y-4" @submit="save">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2>{{ labels[selected] }}</h2>
          <span class="text-sm text-muted" role="status">{{
            dirty
              ? t('marketing.layouts.unsaved')
              : edit.justSaved
                ? t('marketing.layouts.saved')
                : edit.saved.html
                  ? t('marketing.layouts.custom')
                  : t('marketing.layouts.standard')
          }}</span>
        </div>
        <UFormField name="html" :label="t('marketing.layouts.html')" :error="validation">
          <UTextarea
            :model-value="edit.html"
            :disabled="edit.busy"
            :rows="21"
            spellcheck="false"
            autocapitalize="off"
            wrap="off"
            class="w-full"
            :ui="{ base: 'font-mono text-xs leading-relaxed' }"
            @update:model-value="change(String($event))"
          />
        </UFormField>
        <details class="rounded-md border border-default px-3 py-2 text-sm">
          <summary class="cursor-pointer font-medium">{{ t('marketing.layouts.placeholders') }}</summary>
          <p class="mt-2 text-muted">{{ requiredHelp }}</p>
          <p class="my-2 text-muted">{{ repeatHelp }}</p>
          <div class="flex flex-wrap gap-2">
            <code v-for="field in layoutFields" :key="field" class="rounded bg-elevated px-1">{{ token(field) }}</code>
          </div>
        </details>
        <MarketingAlert v-if="edit.problem" color="error" :title="edit.problem" />
        <UButton v-if="edit.conflict" type="button" variant="outline" :loading="edit.busy" @click="reloadSaved">{{
          t('marketing.layouts.reload')
        }}</UButton>
        <div class="flex flex-wrap justify-between gap-2">
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            icon="i-lucide-rotate-ccw"
            :disabled="edit.busy || edit.html === standard"
            @click="change(standard)"
            >{{ t('marketing.layouts.restore') }}</UButton
          >
          <UButton type="submit" icon="i-lucide-save" :disabled="!dirty || edit.conflict" :loading="edit.busy">{{
            t('marketing.layouts.save')
          }}</UButton>
        </div>
      </UForm>
      <div class="min-w-0 space-y-3">
        <MarketingLetter
          :key="selected + styleRevision"
          :copy="sample"
          :language="language"
          :file-ids="selected === 'download' ? [] : undefined"
          :appointment="selected === 'appointment'"
          :template-html="edit.html"
          :invalid-layout="!!validation"
        />
        <UButton
          :to="
            selected === 'appointment'
              ? '/admin/marketing/workflows/new?start=appointment'
              : '/admin/marketing/mailings/new?template=' + selected
          "
          trailing-icon="i-lucide-arrow-right"
          variant="outline"
          >{{ t('marketing.letters.useTemplate') }}</UButton
        >
      </div>
    </div>
  </div>
</template>
