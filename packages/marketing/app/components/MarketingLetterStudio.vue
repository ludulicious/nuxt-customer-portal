<script setup lang="ts">
import {
  newLetterCopy,
  type TemplateContent,
  type LetterCopy,
  type LetterTemplate,
  type LetterDesign,
  type TemplateStyle
} from '../../shared/letter-design'
import { letterPalette } from '../../shared/letter-palette'
import type { DownloadFile } from '../../shared/workspace'
import type { Locale } from '../../shared/types'

const props = defineProps<{
  language: Locale
  defaults?: Partial<Record<LetterTemplate, TemplateContent>>
  layoutEditor?: boolean
  context?: LetterTemplate
  appointment?: boolean
  files?: DownloadFile[]
  newsletter?: string
  fieldPrefix?: string
}>()
const emit = defineEmits<{ select: [files: DownloadFile[]] }>()
const copy = defineModel<LetterCopy>({ required: true })
const { t } = useI18n()
const { activeOrganizationId } = usePortalSession()
const { data: appearance } = await useAsyncData('marketing:template-style:' + activeOrganizationId.value, () =>
  $fetch<{ style: TemplateStyle; brand: { name: string; accent: string; logo: string } }, string>(
    '/api/marketing/admin/template-style'
  )
)
const mode = ref<'write' | 'preview'>(useRoute().query.view === 'preview' ? 'preview' : 'write')
const isAppointment = computed(() => props.appointment ?? props.context === 'appointment')
const template = computed<LetterTemplate>(() => copy.value.design?.template ?? props.context ?? 'newsletter')
function setDesign(part: Partial<LetterDesign>) {
  const merged: LetterDesign = { ...copy.value.design, template: template.value, ...part }
  const design = Object.fromEntries(
    Object.entries(merged).filter(
      ([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && !value.length)
    )
  ) as LetterDesign
  copy.value = { ...copy.value, design }
}
function selectTemplate(kind: LetterTemplate) {
  const saved = props.defaults?.[template.value]?.[props.language] ?? newLetterCopy(template.value, props.language)
  const blank = !copy.value.subject && !copy.value.body && !copy.value.design
  if (props.defaults && (blank || JSON.stringify(copy.value) === JSON.stringify(saved))) {
    copy.value = structuredClone(toRaw(props.defaults[kind]?.[props.language] ?? newLetterCopy(kind, props.language)))
  } else {
    setDesign({ template: kind })
  }
}
function field(key: 'title' | 'eyebrow' | 'subtitle' | 'closing' | 'signature' | 'preheader' | 'appointmentButton') {
  return computed({
    get: () => copy.value.design?.[key],
    set: (value: string | undefined) => setDesign({ [key]: value })
  })
}
const title = field('title'),
  eyebrow = field('eyebrow'),
  subtitle = field('subtitle'),
  closing = field('closing'),
  signature = field('signature'),
  preheader = field('preheader'),
  appointmentButton = field('appointmentButton')
const selected = computed(() => props.files ?? copy.value.design?.files ?? [])
function choose(files: DownloadFile[]) {
  const previous = copy.value.design?.files
  setDesign({
    files: files.map((f) => ({ id: f.id, name: f.name, label: previous?.find((p) => p.id === f.id)?.label }))
  })
  emit('select', files)
}
function labelFile(id: string, label: string) {
  setDesign({
    files: selected.value.map((f) => {
      const next = f.id === id ? label : copy.value.design?.files?.find((x) => x.id === f.id)?.label
      return next ? { id: f.id, name: f.name, label: next } : { id: f.id, name: f.name }
    })
  })
}
const imageId = computed({ get: () => copy.value.design?.imageId, set: (v) => setDesign({ imageId: v }) })
const defaultImage = computed(() =>
  template.value === 'download'
    ? appearance.value?.style.coverId
    : template.value === 'newsletter'
      ? appearance.value?.style.bannerId
      : null
)
const displayImage = computed(() => (imageId.value === undefined ? defaultImage.value : imageId.value))
const accent = computed(() => appearance.value?.style.accent || appearance.value?.brand.accent || '#534369')
const palette = computed(() => letterPalette(accent.value))
const nl = computed(() => props.language === 'nl')
const styleOpen = ref(false)
const inlineField = {
  root: 'block w-full min-w-0',
  base: 'w-full rounded-none border-0 bg-transparent! p-0 text-inherit! placeholder:text-inherit shadow-none'
}
const sectionLabel = computed(() =>
  isAppointment.value
    ? nl.value
      ? 'Voorbereiding op afspraak'
      : 'Appointment preparation'
    : template.value === 'download'
      ? nl.value
        ? 'Je downloads'
        : 'Your downloads'
      : nl.value
        ? 'Nieuwsbrief'
        : 'Newsletter'
)
</script>

<template>
  <div
    class="letter-studio w-full space-y-4"
    :style="{ '--letter-accent': accent, '--letter-ink': palette.onAccent, '--letter-text': palette.text }"
  >
    <div v-if="!layoutEditor" class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex gap-1">
        <UButton
          v-for="tab in ['write', 'preview'] as const"
          :key="tab"
          type="button"
          color="neutral"
          :variant="mode === tab ? 'soft' : 'ghost'"
          :aria-pressed="mode === tab"
          :icon="tab === 'write' ? 'i-lucide-pencil' : 'i-lucide-eye'"
          @click="mode = tab"
          >{{ t(tab === 'write' ? 'marketing.letters.write' : 'marketing.letters.preview') }}</UButton
        >
      </div>
      <USelect
        v-if="!context"
        :model-value="template"
        :aria-label="t('marketing.templates.visualStyle')"
        class="w-44 shrink-0"
        :items="[
          { value: 'newsletter', label: t('marketing.templates.styleBanner') },
          { value: 'download', label: t('marketing.templates.styleCover') },
          { value: 'appointment', label: t('marketing.templates.styleSimple') }
        ]"
        @update:model-value="selectTemplate($event as LetterTemplate)"
      />
    </div>
    <template v-if="layoutEditor || mode === 'write'">
      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField :name="fieldPrefix ? fieldPrefix + '.subject' : 'subject'" :label="t('marketing.subject')"
          ><UInput v-model="copy.subject" class="w-full"
        /></UFormField>
        <UFormField :label="t('marketing.letters.preheader')"><UInput v-model="preheader" class="w-full" /></UFormField>
      </div>
      <div class="letter-sheet">
        <div class="letter-brand" :class="{ 'justify-center': template === 'newsletter' }">
          <img v-if="appearance?.brand.logo" :src="appearance.brand.logo" :alt="appearance.brand.name" />
          <b v-else>{{ appearance?.brand.name }}</b>
        </div>
        <div
          class="letter-head"
          :class="'layout-' + template"
          :style="
            template === 'newsletter' && displayImage
              ? {
                  color: '#fff',
                  backgroundImage:
                    'linear-gradient(#1e12227a,#1e12227a),url(/api/marketing/admin/artwork/' + displayImage + ')'
                }
              : {}
          "
        >
          <div class="letter-head-copy">
            <UInput
              v-model="eyebrow"
              variant="none"
              :ui="inlineField"
              :placeholder="sectionLabel"
              :aria-label="t('marketing.letters.eyebrow')"
              class="letter-eyebrow"
              maxlength="90"
            />
            <UTextarea
              v-model="title"
              autoresize
              :rows="1"
              variant="none"
              :ui="inlineField"
              :placeholder="copy.subject || t('marketing.letters.title')"
              :aria-label="t('marketing.letters.title')"
              class="letter-title"
              maxlength="150"
            />
            <UTextarea
              v-model="subtitle"
              autoresize
              :rows="1"
              variant="none"
              :ui="inlineField"
              :placeholder="t('marketing.letters.subtitle')"
              :aria-label="t('marketing.letters.subtitle')"
              class="letter-subtitle"
              maxlength="150"
            />
          </div>
          <div v-if="template === 'download'" class="letter-cover">
            <img v-if="displayImage" :src="'/api/marketing/admin/artwork/' + displayImage" alt="" /><span v-else>{{
              title || copy.subject || sectionLabel
            }}</span>
          </div>
        </div>
        <div class="letter-copy">
          <UFormField :name="fieldPrefix ? fieldPrefix + '.body' : 'body'" :aria-label="t('marketing.message')"
            ><MarketingMessageEditor v-model="copy.body" :language="language" :appointment="isAppointment" :rows="4"
          /></UFormField>
          <div v-if="selected.length" class="mt-4 space-y-2">
            <label v-for="f in selected" :key="f.id" class="letter-download"
              ><UIcon name="i-lucide-download" /><UInput
                variant="none"
                :ui="inlineField"
                :model-value="copy.design?.files?.find((existing) => existing.id === f.id)?.label"
                :aria-label="t('marketing.letters.fileLabel', { file: f.name })"
                :placeholder="'Download ' + f.name"
                maxlength="120"
                @update:model-value="labelFile(f.id, String($event))"
            /></label>
          </div>
          <MarketingFiles class="my-3" :ids="selected.map((f) => f.id)" @select="choose" />
          <UFormField v-if="isAppointment" :label="t('marketing.letters.appointmentButton')"
            ><UInput v-model="appointmentButton" :placeholder="t('marketing.letters.appointmentLink')"
          /></UFormField>
          <div class="letter-sign">
            <UInput
              v-model="closing"
              variant="none"
              :ui="inlineField"
              :placeholder="nl ? 'Hartelijks,' : 'Warm regards,'"
              :aria-label="t('marketing.letters.closing')"
              maxlength="100"
            /><UInput
              v-model="signature"
              variant="none"
              :ui="inlineField"
              :placeholder="appearance?.style.signature || appearance?.brand.name"
              :aria-label="t('marketing.letters.signature')"
              maxlength="100"
            />
          </div>
        </div>
      </div>
      <div
        v-if="template !== 'appointment'"
        class="rounded-lg border border-default px-3.5 py-2.5"
        :class="styleOpen || layoutEditor ? 'space-y-3' : ''"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <UButton
            v-if="!layoutEditor"
            type="button"
            icon="i-lucide-image"
            variant="ghost"
            color="neutral"
            size="sm"
            :aria-expanded="styleOpen"
            @click="styleOpen = !styleOpen"
            >{{ t(template === 'download' ? 'marketing.letters.cover' : 'marketing.letters.banner') }}</UButton
          >
          <span v-else class="text-sm font-medium">{{
            t(template === 'download' ? 'marketing.letters.cover' : 'marketing.letters.banner')
          }}</span>
          <UButton
            v-if="(styleOpen || layoutEditor) && imageId !== undefined"
            type="button"
            variant="link"
            size="sm"
            @click="imageId = undefined"
            >{{ t('marketing.visual.portalImage') }}</UButton
          >
        </div>
        <MarketingArtwork
          v-if="styleOpen || layoutEditor"
          v-model="imageId"
          :fallback="defaultImage"
          :label="
            layoutEditor
              ? t(template === 'download' ? 'marketing.visual.chooseCover' : 'marketing.visual.chooseBanner')
              : t('marketing.letters.chooseImage')
          "
        />
      </div>
    </template>
    <MarketingLetter
      v-else
      :copy="copy"
      :language="language"
      :appointment="isAppointment"
      :file-ids="files?.map((f) => f.id)"
      :newsletter="newsletter"
    />
  </div>
</template>

<style scoped>
.letter-sheet {
  width: 100%;
  background: #fff;
  color: #302b35;
  border: 1px solid #e4dfe5;
  border-radius: 10px;
  overflow: hidden;
}
.letter-brand {
  display: flex;
  align-items: center;
  padding: 14px 5.5%;
  min-height: 60px;
  font:
    700 23px Georgia,
    serif;
  color: var(--letter-text);
}
.letter-brand img {
  max-width: 160px;
  height: 40px;
  object-fit: contain;
}
.letter-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 24px 5.5%;
  background: color-mix(in srgb, var(--letter-accent) 8%, white);
}
.letter-head :deep(textarea) {
  resize: none;
  field-sizing: content;
}
.letter-head-copy {
  flex: 1;
  min-width: 0;
}
.letter-head :deep(:is(input, textarea)),
.letter-sign :deep(input),
.letter-download :deep(input) {
  display: block;
  width: 100%;
  background: transparent;
  border: 0;
  color: inherit;
  min-width: 0;
}
.letter-head :deep(:is(input, textarea))::placeholder,
.letter-sign :deep(input)::placeholder,
.letter-download :deep(input)::placeholder {
  color: inherit;
  opacity: 0.78;
}
.letter-head :deep(:is(input, textarea)):focus-visible,
.letter-sign :deep(input):focus-visible,
.letter-download :deep(input):focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 3px;
}
.letter-eyebrow :deep(input) {
  font:
    700 11px/1.6 Arial,
    sans-serif;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}
.letter-title :deep(textarea) {
  font:
    700 clamp(24px, 2.25vw, 36px)/1.16 Georgia,
    serif;
  letter-spacing: -0.03em;
}
.letter-subtitle :deep(textarea),
.letter-sign > :last-child :deep(input) {
  font:
    italic 26px/1.3 Georgia,
    serif;
  color: var(--letter-text);
}
.layout-newsletter {
  background-color: var(--letter-text);
  background-size: cover;
  background-position: center;
  text-align: center;
  color: var(--letter-ink);
  padding-block: 36px;
}
.layout-newsletter :deep(:is(input, textarea)) {
  text-align: center;
  color: inherit;
}
.letter-cover {
  flex: 0 0 84px;
  background: #fffdf7;
  box-shadow: 2px 3px 0 #ccc6cf;
  transform: rotate(3deg);
  border-left: 3px solid var(--letter-accent);
  color: var(--letter-text);
  font:
    italic 15px/1.3 Georgia,
    serif;
}
.letter-cover span {
  display: block;
  padding: 12px 8px;
  min-height: 110px;
}
.letter-cover img {
  width: 100%;
  height: auto;
}
.letter-copy {
  padding: 18px 5.5% 25px;
  color: #332c37;
  color-scheme: light;
  --portal-surface: #ffffff;
  --portal-surface-ink: #18181b;
  --portal-surface-text: #27272a;
  --portal-surface-muted: #52525b;
  --portal-surface-border: #e4e4e7;
  --portal-control-border: #d4d4d8;
  --portal-surface-hover: #f4f4f5;
  --portal-surface-active: #e4e4e7;
  --ui-primary: var(--letter-text);
  --ui-bg: #ffffff;
  --ui-bg-muted: #f4f4f5;
  --ui-bg-elevated: #f4f4f5;
  --ui-bg-accented: #e4e4e7;
  --ui-bg-inverted: #18181b;
  --ui-text: #27272a;
  --ui-text-highlighted: #18181b;
  --ui-text-toned: #3f3f46;
  --ui-text-muted: #52525b;
  --ui-text-dimmed: #71717a;
  --ui-text-inverted: #ffffff;
  --ui-border: #e4e4e7;
  --ui-border-muted: #e4e4e7;
  --ui-border-accented: #d4d4d8;
}
.letter-copy :deep([role='textbox']) {
  min-height: 84px;
}
.letter-download {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--letter-accent);
  color: var(--letter-ink);
  padding: 9px 14px;
  border-radius: 6px;
  max-width: 340px;
  font-weight: 600;
}
.letter-sign {
  padding-top: 10px;
}
.letter-sign > :first-child :deep(input) {
  font-size: 14px;
  color: #605968;
}
</style>
