<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { Locale, SignupForm } from '../../../../shared/types'
import type { SignupFormInput } from '../../../../shared/validation'

const { t, loadLocaleMessages } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('signup-forms')
const { data: options, error: optionsError } = await useAsyncData('marketing:options', api.options)
const { data: settings, error: settingsError } = await useAsyncData('marketing:email-settings', api.emailSettings)
const editing = shallowRef<SignupForm | null>()
const preview = shallowRef<SignupForm>()
const previewOpen = ref(false)
const previewLocale = ref<Locale>('en')
const busy = ref(false)
const failure = ref('')
const createLabel = computed(() =>
  options.value?.purposes.length && settings.value ? t('marketing.signup.new') : undefined
)
const previewCopy = computed(() => {
  const form = preview.value
  const purpose = options.value?.purposes.find(({ id }) => id === form?.purposeId)
  if (form && purpose) {
    const locale = previewLocale.value
    const languages = portalLanguages.filter(({ value }) => !!form.copy[value].title).map(({ value }) => value)
    const topic = form.topicLabel?.[locale] || form.topicLabel?.[locale === 'en' ? 'nl' : 'en'] || purpose.name
    return { ...form.copy[locale], locale, languages, topic, revision: form.revision }
  }
  return undefined
})

function edit(form: SignupForm | null) {
  editing.value = form && editing.value?.id === form.id ? undefined : form
  failure.value = ''
}

async function showPreview(form: SignupForm) {
  const languages = portalLanguages.filter(({ value }) => !!form.copy[value].title)
  await Promise.all(languages.map(({ value }) => loadLocaleMessages(value)))
  const fallback = settings.value?.defaultLocale ?? 'en'
  previewLocale.value = form.copy[fallback].title ? fallback : (languages[0]?.value ?? fallback)
  preview.value = form
  previewOpen.value = true
}

async function save(input: SignupFormInput) {
  busy.value = true
  failure.value = ''
  try {
    await api.saveSignupForm(input, editing.value?.id)
    editing.value = undefined
    await Promise.all([refresh(), refreshNuxtData('marketing:signup-form-options')])
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = t(code === 'SIGNUP_PURPOSE_IN_USE' ? 'marketing.signup.purposeInUse' : 'marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.signup.forms')"
    :description="t('marketing.signup.intro')"
    icon="i-lucide-list-checks"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.signup.empty')"
    :empty-description="t('marketing.signup.emptyHelp')"
    :first-create-label="createLabel"
    :create-label="createLabel"
    :editing="editing !== undefined"
    :load-error="error || optionsError || settingsError ? t('marketing.loadFailed') : undefined"
    :action-error="failure"
    @page="setPage"
    @create="edit(null)"
  >
    <MarketingAlert v-if="options && !options.purposes.length" :title="t('marketing.purposeRequired')" color="warning">
      <template #actions>
        <UButton color="neutral" size="sm" variant="outline" to="/admin/marketing/purposes">{{
          t('marketing.purposes')
        }}</UButton>
      </template>
    </MarketingAlert>
    <MarketingSignupFormEditor
      v-if="editing === null && settings && options"
      :form="null"
      :settings="settings"
      :purposes="options.purposes"
      :busy="busy"
      @save="save"
      @cancel="editing = undefined"
    />
    <template v-for="form in data?.items" :key="form.id">
      <UCard>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-semibold">{{ form.name }}</h2>
            <p class="text-sm text-muted">{{ options?.purposes.find(({ id }) => id === form.purposeId)?.name }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UBadge color="neutral" variant="subtle">{{
              t(form.published ? 'marketing.signup.published' : 'marketing.signup.draft')
            }}</UBadge>
            <UButton
              v-if="form.published"
              color="neutral"
              variant="outline"
              size="sm"
              :to="`/marketing/signup/${form.slug}`"
              target="_blank"
            >
              {{ t('marketing.signup.open') }}
            </UButton>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-eye" @click="showPreview(form)">
              {{ t('marketing.signup.previewAction') }}
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              size="sm"
              icon="i-lucide-pencil"
              :aria-label="t('marketing.edit')"
              :disabled="busy"
              @click="edit(form)"
            />
          </div>
        </div>
      </UCard>
      <MarketingSignupFormEditor
        v-if="editing?.id === form.id && settings && options"
        :key="form.id"
        :form="editing"
        :settings="settings"
        :purposes="options.purposes"
        :busy="busy"
        @save="save"
        @cancel="editing = undefined"
      />
    </template>
  </MarketingList>
  <UModal
    v-if="previewOpen && previewCopy"
    v-model:open="previewOpen"
    :title="t('marketing.signup.preview')"
    :description="t('marketing.signup.previewHelp')"
  >
    <template #body>
      <div class="space-y-4">
        <UTabs
          v-if="previewCopy.languages.length > 1"
          v-model="previewLocale"
          :items="portalLanguages.filter(({ value }) => previewCopy?.languages.includes(value))"
          :content="false"
          variant="link"
        />
        <div>
          <h3 class="text-lg font-semibold">{{ previewCopy.title }}</h3>
          <p v-if="previewCopy.description" class="mt-1 whitespace-pre-line text-sm text-muted">
            {{ previewCopy.description }}
          </p>
        </div>
        <MarketingSignupFields :key="previewLocale" :form="previewCopy" preview />
      </div>
    </template>
  </UModal>
</template>
