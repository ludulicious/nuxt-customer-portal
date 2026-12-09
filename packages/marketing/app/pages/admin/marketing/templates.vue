<script setup lang="ts">
import { templateStyleSchema, defaultTemplateStyle, type TemplateStyle } from '../../../../shared/letter-design'

const { activeOrganizationId } = usePortalSession()
const { t } = useI18n()
const { data, error, refresh } = await useAsyncData('marketing:template-style:' + activeOrganizationId.value, () =>
  $fetch<{ style: TemplateStyle; brand: { name: string; accent: string; logo: string } }, string>(
    '/api/marketing/admin/template-style'
  )
)
const state = reactive({ ...defaultTemplateStyle, ...data.value?.style })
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
    <div v-if="data" class="space-y-6">
      <MarketingLayoutEditor :key="activeOrganizationId ?? ''" :style-revision="generation" />
      <details class="mk-box">
        <summary class="cursor-pointer font-medium">{{ t('marketing.letters.portalStyle') }}</summary>
        <UForm novalidate :schema="templateStyleSchema" :state="state" class="mt-5 max-w-lg space-y-5" @submit="save">
          <UFormField name="accent" :label="t('marketing.letters.accent')"
            ><div class="flex items-center gap-2">
              <UInput
                type="color"
                class="w-16"
                :ui="{ base: 'h-9 cursor-pointer p-1' }"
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
      </details>
    </div>
  </MarketingWorkspace>
</template>
