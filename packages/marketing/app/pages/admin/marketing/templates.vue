<script setup lang="ts">
import {
  templateStyleSchema,
  defaultTemplateStyle,
  newLetterCopy,
  type LetterTemplate,
  type TemplateStyle
} from '../../../../shared/letter-design'

const { t, locale } = useI18n()
const { data, error, refresh } = await useAsyncData('marketing:template-style', () =>
  $fetch<{ style: TemplateStyle; brand: { name: string; accent: string; logo: string } }, string>(
    '/api/marketing/admin/template-style'
  )
)
const state = reactive({ ...defaultTemplateStyle, ...data.value?.style }),
  selected = ref<LetterTemplate>('download')
const lang = computed(() => (locale.value === 'nl' ? 'nl' : 'en')),
  sample = computed(() => newLetterCopy(selected.value, lang.value))
const saved = ref(false),
  failure = ref(false),
  busy = ref(false),
  generation = ref(0)
async function save() {
  busy.value = true
  failure.value = false
  try {
    await $fetch<TemplateStyle, string>('/api/marketing/admin/template-style', { method: 'PUT', body: state })
    await refresh()
    generation.value++
    saved.value = true
  } catch {
    failure.value = true
  } finally {
    busy.value = false
  }
}
watch(state, () => (saved.value = false))
</script>

<template>
  <MarketingWorkspace
    :title="t('marketing.letters.templates')"
    back="/admin/marketing/management"
    :back-label="t('marketing.studio.management')"
  >
    <MarketingAlert v-if="failure || error" color="error" :title="t('marketing.saveFailed')" />
    <div v-if="data" class="grid items-start gap-6 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
      <UForm novalidate :schema="templateStyleSchema" :state="state" class="mk-box space-y-5" @submit="save">
        <h2>{{ t('marketing.letters.portalStyle') }}</h2>
        <UFormField name="accent" :label="t('marketing.letters.accent')"
          ><div class="flex items-center gap-2">
            <UInput
              type="color"
              :model-value="state.accent || data.brand.accent"
              @update:model-value="state.accent = String($event)"
            /><UButton type="button" variant="link" @click="state.accent = null">{{
              t('marketing.letters.useBrand')
            }}</UButton>
          </div></UFormField
        >
        <UFormField name="signature" :label="t('marketing.letters.signature')"
          ><UInput v-model="state.signature" :placeholder="data.brand.name" class="w-full"
        /></UFormField>
        <UFormField :label="t('marketing.letters.banner')"
          ><MarketingArtwork v-model="state.bannerId" :label="t('marketing.letters.chooseImage')"
        /></UFormField>
        <UFormField :label="t('marketing.letters.cover')"
          ><MarketingArtwork v-model="state.coverId" :label="t('marketing.letters.chooseImage')"
        /></UFormField>
        <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton
        ><span v-if="saved" role="status" class="ml-2 text-sm">{{ t('marketing.studio.saved') }}</span>
      </UForm>
      <div class="space-y-4">
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="kind in ['download', 'newsletter', 'appointment'] as const"
            :key="kind"
            :variant="selected === kind ? 'solid' : 'outline'"
            :aria-pressed="selected === kind"
            @click="selected = kind"
            >{{
              t(
                kind === 'download'
                  ? 'marketing.letters.download'
                  : kind === 'newsletter'
                    ? 'marketing.letters.newsletter'
                    : 'marketing.letters.appointment'
              )
            }}</UButton
          >
        </div>
        <MarketingLetter
          :key="selected + generation"
          :copy="sample"
          :language="lang"
          :file-ids="selected === 'download' ? [] : undefined"
          :appointment="selected === 'appointment'"
        />
        <UButton
          :to="
            selected === 'appointment'
              ? '/admin/marketing/workflows/new?start=appointment'
              : '/admin/marketing/mailings/new?template=' + selected
          "
          trailing-icon="i-lucide-arrow-right"
          >{{ t('marketing.letters.useTemplate') }}</UButton
        >
      </div>
    </div>
  </MarketingWorkspace>
</template>
