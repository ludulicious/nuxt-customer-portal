<script setup lang="ts">
import type { SignupForm } from '../../../../shared/types'
import type { SignupFormInput } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('signup-forms')
const { data: options, error: optionsError } = await useAsyncData('marketing:options', api.options)
const { data: settings, error: settingsError } = await useAsyncData('marketing:email-settings', api.emailSettings)
const editing = shallowRef<SignupForm | null>()
const preview = shallowRef<SignupForm>()
const previewOpen = ref(false)
const busy = ref(false)
const failure = ref('')
const createLabel = computed(() =>
  options.value?.purposes.length && settings.value ? t('marketing.signup.new') : undefined
)
const previewTopic = computed(() => options.value?.purposes.find(({ id }) => id === preview.value?.purposeId))

function edit(form: SignupForm | null) {
  editing.value = form && editing.value?.id === form.id ? undefined : form
  failure.value = ''
}

function showPreview(form: SignupForm) {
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
    failure.value = t(
      code === 'SIGNUP_PURPOSE_IN_USE'
        ? 'marketing.signup.purposeInUse'
        : code === 'SIGNUP_QUESTION_IN_USE'
          ? 'marketing.signup.questionInUse'
          : 'marketing.saveFailed'
    )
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
  <MarketingSignupFormPreview
    v-if="previewOpen && preview && previewTopic && settings"
    v-model:open="previewOpen"
    :draft="preview"
    :topic="previewTopic"
    :initial-language="settings.defaultLocale"
  />
</template>
