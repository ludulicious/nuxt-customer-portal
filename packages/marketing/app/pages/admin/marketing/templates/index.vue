<script setup lang="ts">
import {
  defaultTemplateStyle,
  templateStyleSchema,
  type LetterTemplate,
  type TemplateStyle
} from '../../../../../shared/letter-design'
import {
  starterTemplateDefaults,
  templateVisualStyle,
  type MarketingTemplate
} from '../../../../../shared/email-templates'
import type { EmailKind } from '../../../../../shared/validation'

const api = useMarketing()
const { activeOrganizationId } = usePortalSession()
const { t, locale } = useI18n()
const language = computed<'nl' | 'en'>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const [styleResult, templatesResult] = await Promise.all([
  useAsyncData('marketing:template-style:' + activeOrganizationId.value, () =>
    $fetch<{ style: TemplateStyle; brand: { name: string; accent: string; logo: string } }, string>(
      '/api/marketing/admin/template-style'
    )
  ),
  useAsyncData('marketing:templates:' + activeOrganizationId.value, () => api.templates())
])

const styleData = styleResult.data
const templates = computed(() => templatesResult.data.value ?? [])
const loadError = computed(() => Boolean(styleResult.error.value || templatesResult.error.value))

const styleState = reactive({ ...defaultTemplateStyle, ...styleData.value?.style })
const styleSaved = ref(false)
const styleFailure = ref(false)
const styleBusy = ref(false)
watch(styleState, () => {
  styleSaved.value = false
})
async function saveStyle() {
  styleBusy.value = true
  styleFailure.value = false
  try {
    await $fetch<TemplateStyle, string>('/api/marketing/admin/template-style', { method: 'PUT', body: styleState })
    await styleResult.refresh()
    styleSaved.value = true
  } catch {
    styleFailure.value = true
  } finally {
    styleBusy.value = false
  }
}

const filter = ref<'all' | EmailKind>('all')
const filteredTemplates = computed(() =>
  filter.value === 'all' ? templates.value : templates.value.filter((item) => item.kind === filter.value)
)
const filterTabs = computed(() => [
  { value: 'all' as const, label: t('marketing.templates.all') },
  { value: 'marketing' as const, label: t('marketing.templates.usedForMarketing') },
  { value: 'appointment' as const, label: t('marketing.templates.usedForAppointment') },
  { value: 'topic-invitation' as const, label: t('marketing.templates.usedForInvitation') }
])

function displayName(item: MarketingTemplate) {
  return item.builtInStarter ? starterTemplateDefaults[item.builtInStarter].name[language.value] : item.name
}
function subjectPreview(item: MarketingTemplate) {
  return (
    item.copy[language.value]?.subject ||
    item.copy[language.value === 'nl' ? 'en' : 'nl']?.subject ||
    t('marketing.translationMissing')
  )
}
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
function useRouteFor(item: MarketingTemplate) {
  if (item.kind === 'appointment') {
    return item.builtInStarter
      ? '/admin/marketing/workflows/new?start=appointment&template=appointment'
      : '/admin/marketing/workflows/new?start=appointment&template=' + encodeURIComponent(item.id)
  }
  const style = templateVisualStyle(item)
  if (item.defaultFor === 'download' || style === 'download') {
    return '/admin/marketing/downloads/new?template=' + encodeURIComponent(item.id)
  }
  return '/admin/marketing/mailings/new?template=' + encodeURIComponent(item.id)
}
function useActionLabel(item: MarketingTemplate) {
  if (item.kind === 'appointment') {
    return t('marketing.templates.useInAppointment')
  }
  return t(
    item.defaultFor === 'download' || templateVisualStyle(item) === 'download'
      ? 'marketing.templates.useInDownload'
      : 'marketing.templates.useInMailing'
  )
}

const deleteOpen = ref(false)
const pendingDelete = shallowRef<MarketingTemplate>()
const deleteBusy = ref(false)
const deleteError = ref('')
function promptDelete(item: MarketingTemplate) {
  deleteError.value = ''
  pendingDelete.value = item
  deleteOpen.value = true
}
async function confirmDelete() {
  if (!pendingDelete.value || deleteBusy.value) {
    return
  }
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await api.deleteTemplate(pendingDelete.value.id)
    deleteOpen.value = false
    await templatesResult.refresh()
    await refreshNuxtData('marketing:email-options')
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    deleteError.value = t(code === 'TEMPLATE_IN_USE' ? 'marketing.templates.inUse' : 'marketing.saveFailed')
    deleteOpen.value = false
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <MarketingWorkspace
    :title="t('marketing.letters.templates')"
    :description="t('marketing.templates.subtitle')"
    back="/admin/marketing/management"
    :back-label="t('marketing.studio.management')"
  >
    <template #actions>
      <UButton icon="i-lucide-plus" to="/admin/marketing/templates/new">{{ t('marketing.templates.new') }}</UButton>
    </template>

    <MarketingAlert v-if="loadError" color="error" class="mb-4" :title="t('marketing.loadFailed')" />
    <MarketingAlert v-if="deleteError" color="error" class="mb-4" :title="deleteError" />

    <div v-if="!loadError" class="space-y-6">
      <div class="flex flex-wrap gap-2" role="tablist" :aria-label="t('marketing.templates.usedFor')">
        <UButton
          v-for="tab in filterTabs"
          :key="tab.value"
          type="button"
          size="sm"
          :variant="filter === tab.value ? 'solid' : 'outline'"
          :color="filter === tab.value ? 'primary' : 'neutral'"
          :aria-pressed="filter === tab.value"
          @click="filter = tab.value"
          >{{ tab.label }}</UButton
        >
      </div>

      <div v-if="filteredTemplates.length" class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article v-for="item in filteredTemplates" :key="item.id" class="mk-box flex flex-col justify-between gap-4">
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center gap-1.5">
              <UBadge color="neutral" variant="subtle">{{ kindLabel(item.kind) }}</UBadge>
              <UBadge v-if="item.defaultFor" color="primary" variant="subtle">{{
                defaultLabel(item.defaultFor)
              }}</UBadge>
              <UBadge v-if="item.builtInStarter" color="neutral" variant="outline">{{
                t('marketing.templates.starter')
              }}</UBadge>
              <UBadge v-if="item.html" color="neutral" variant="outline">{{
                t('marketing.templates.customHtml')
              }}</UBadge>
            </div>
            <div>
              <NuxtLink
                :to="'/admin/marketing/templates/' + encodeURIComponent(item.id)"
                class="block font-serif text-xl font-semibold text-highlighted hover:text-primary"
                >{{ displayName(item) }}</NuxtLink
              >
              <p class="mt-1 line-clamp-2 text-sm text-muted">{{ subjectPreview(item) }}</p>
            </div>
            <p v-if="item.kind !== 'topic-invitation'" class="text-xs text-muted">
              {{ t('marketing.templates.visualStyle') }}: {{ styleLabel(templateVisualStyle(item)) }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 border-t border-default pt-3">
            <UButton
              size="sm"
              variant="soft"
              icon="i-lucide-pencil"
              :to="'/admin/marketing/templates/' + encodeURIComponent(item.id)"
              >{{ t('marketing.templates.edit') }}</UButton
            >
            <UButton
              size="sm"
              variant="ghost"
              color="neutral"
              icon="i-lucide-copy"
              :to="'/admin/marketing/templates/new?duplicate=' + encodeURIComponent(item.id)"
              >{{ t('marketing.templates.duplicate') }}</UButton
            >
            <UButton
              v-if="item.kind !== 'topic-invitation'"
              size="sm"
              variant="ghost"
              color="neutral"
              trailing-icon="i-lucide-arrow-right"
              :to="useRouteFor(item)"
              :title="useActionLabel(item)"
              >{{ t('marketing.letters.useTemplate') }}</UButton
            >
            <UButton
              v-if="!item.builtInStarter"
              class="ml-auto"
              size="sm"
              variant="ghost"
              color="error"
              icon="i-lucide-trash-2"
              :aria-label="t('marketing.templates.delete')"
              @click="promptDelete(item)"
            />
          </div>
        </article>
      </div>
      <p v-else class="mk-box mk-note">{{ t('marketing.templates.empty') }}</p>

      <details v-if="styleData" class="mk-box">
        <summary class="cursor-pointer font-medium">{{ t('marketing.letters.portalStyle') }}</summary>
        <MarketingAlert v-if="styleFailure" color="error" class="mt-4" :title="t('marketing.saveFailed')" />
        <UForm
          novalidate
          :schema="templateStyleSchema"
          :state="styleState"
          class="mt-5 max-w-lg space-y-5"
          @submit="saveStyle"
        >
          <UFormField name="accent" :label="t('marketing.letters.accent')">
            <div class="flex items-center gap-2">
              <UInput
                type="color"
                class="w-16"
                :ui="{ base: 'h-9 cursor-pointer p-1' }"
                :model-value="styleState.accent || styleData.brand.accent"
                @update:model-value="styleState.accent = String($event)"
              />
              <UButton type="button" variant="link" @click="styleState.accent = null">{{
                t('marketing.letters.useBrand')
              }}</UButton>
            </div>
          </UFormField>
          <UFormField name="signature" :label="t('marketing.letters.signature')">
            <UInput v-model="styleState.signature" :placeholder="styleData.brand.name" class="w-full" />
          </UFormField>
          <UFormField :label="t('marketing.letters.banner')">
            <MarketingArtwork v-model="styleState.bannerId" :label="t('marketing.letters.chooseImage')" />
          </UFormField>
          <UFormField :label="t('marketing.letters.cover')">
            <MarketingArtwork v-model="styleState.coverId" :label="t('marketing.letters.chooseImage')" />
          </UFormField>
          <UButton type="submit" :loading="styleBusy">{{ t('marketing.save') }}</UButton>
          <span v-if="styleSaved" role="status" class="ml-2 text-sm">{{ t('marketing.studio.saved') }}</span>
        </UForm>
      </details>
    </div>

    <ConfirmationModal
      v-if="deleteOpen && pendingDelete"
      v-model:open="deleteOpen"
      title="marketing.templates.delete"
      message="marketing.templates.deleteConfirm"
      :message-params="{ name: displayName(pendingDelete) }"
      confirm-text="marketing.templates.delete"
      confirm-color="error"
      @confirm="confirmDelete"
    />
  </MarketingWorkspace>
</template>
