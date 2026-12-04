<script setup lang="ts">
import type { FormQuestion } from '@nuxt-customer-portal/core/shared/forms'
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { MarketingEmailSettings, Purpose, SignupForm } from '../../shared/types'
import { signupFormSchema, type SignupFormInput } from '../../shared/validation'

const props = defineProps<{
  form: SignupForm | null
  settings: MarketingEmailSettings
  purposes: Pick<Purpose, 'id' | 'name' | 'label'>[]
  busy: boolean
}>()
const emit = defineEmits<{ save: [input: SignupFormInput]; cancel: [] }>()
const { t, locale } = useI18n()
const state = reactive<SignupFormInput & { questions: FormQuestion[] }>({
  name: props.form?.name ?? '',
  purposeId: props.form?.purposeId ?? '',
  published: props.form?.published ?? false,
  questions: JSON.parse(JSON.stringify(props.form?.questions ?? [])),
  copy: {
    en: { title: '', description: '', ...props.form?.copy.en },
    nl: { title: '', description: '', ...props.form?.copy.nl }
  }
})
const previewOpen = ref(false)
const previewTopic = computed(() => props.purposes.find(({ id }) => id === state.purposeId))
const hasTitle = computed(() => !!(state.copy.en.title.trim() || state.copy.nl.title.trim()))
const languages = computed(() =>
  portalLanguages.filter((item) => props.settings.languages.includes(item.value) || !!state.copy[item.value].title)
)
const language = ref(languages.value.find(({ value }) => value === locale.value)?.value ?? props.settings.defaultLocale)
const schema = useProductFormSchema(signupFormSchema, (issue) => {
  if (issue.code === 'custom' && issue.path.at(-2) === 'scale') {
    return t(issue.path.at(-1) === 'max' ? 'forms.sliderInvalidMax' : 'forms.sliderInvalidStep')
  }
  if (issue.message === 'signupConsentPurpose') {
    return t('marketing.signup.consentPurposeInvalid')
  }
  if (issue.path[0] === 'purposeId') {
    return t('marketing.choosePurposeRequired')
  }
  if (issue.message === 'signupTitleRequired') {
    return t('marketing.signup.titleRequired')
  }
})
function consentOptions(questionId: string) {
  const purposes = props.purposes
    .filter(
      ({ id }) =>
        id !== state.purposeId &&
        !state.questions.some(
          (question) => question.id !== questionId && question.type === 'marketing' && question.purposeId === id
        )
    )
    .map(({ id, name }) => ({ value: id, label: name }))
  return [{ value: 'no-purpose', label: t('marketing.signup.noConsentPurpose') }, ...purposes]
}
function selectErrorLanguage(event: { errors: Array<{ name?: string }> }) {
  const name = event.errors[0]?.name
  const translation = name?.match(/\.label\.(en|nl)$/)?.[1]
  if (translation === 'en' || translation === 'nl') {
    language.value = translation
  }
}
</script>

<template>
  <UCard @keydown.esc.stop="!busy && emit('cancel')">
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-semibold">{{ t(form ? 'marketing.signup.edit' : 'marketing.signup.new') }}</h2>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('marketing.cancel')"
          :disabled="busy"
          @click="emit('cancel')"
        />
      </div>
    </template>
    <UForm
      :schema="schema"
      :state="state"
      :validate-on="['change']"
      novalidate
      class="space-y-4"
      @submit="emit('save', $event.data)"
      @error="selectErrorLanguage"
    >
      <UFormField name="name" :label="t('marketing.name')" required>
        <UInput v-model="state.name" class="w-full" :disabled="busy" />
      </UFormField>
      <UFormField name="purposeId" :label="t('marketing.purpose')" required>
        <USelectMenu
          v-model="state.purposeId"
          :items="purposes.map(({ id, name }) => ({ id, name }))"
          value-key="id"
          label-key="name"
          :aria-label="t('marketing.purpose')"
          :placeholder="t('marketing.choosePurpose')"
          :disabled="busy"
          class="w-full"
        />
      </UFormField>
      <UFormField name="copy">
        <UTabs
          v-model="language"
          :items="languages"
          variant="link"
          :content="false"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
      </UFormField>
      <UFormField :name="`copy.${language}.title`" :label="t('marketing.signup.title')">
        <UInput v-model="state.copy[language].title" class="w-full" :disabled="busy" />
      </UFormField>
      <UFormField :name="`copy.${language}.description`" :label="t('marketing.signup.description')">
        <UTextarea v-model="state.copy[language].description" class="w-full" :disabled="busy" />
      </UFormField>
      <PortalFormQuestionsEditor
        v-model="state.questions"
        :language="language"
        allow-consent
        :yes-no-label="t('marketing.signup.yesNo')"
        :required-help="t('marketing.signup.nameEmailHelp')"
      >
        <template #consent="{ question, index }">
          <UFormField
            :name="`questions.${index}.purposeId`"
            :label="t('marketing.purpose')"
            :description="t('marketing.signup.consentQuestionHelp')"
          >
            <USelectMenu
              :model-value="question.purposeId ?? 'no-purpose'"
              :items="consentOptions(question.id)"
              value-key="value"
              :aria-label="t('marketing.purpose')"
              :disabled="busy"
              class="w-full sm:w-72"
              @update:model-value="question.purposeId = $event === 'no-purpose' ? null : $event"
            />
            <template v-if="consentOptions(question.id).length === 1" #help>
              <NuxtLink to="/admin/marketing/purposes" class="text-primary underline">
                {{ t('marketing.purposes') }}
              </NuxtLink>
            </template>
          </UFormField>
        </template>
      </PortalFormQuestionsEditor>
      <UFormField name="published">
        <UCheckbox
          v-model="state.published"
          :label="t('marketing.signup.publish')"
          :description="t('marketing.signup.publishHelp')"
          :disabled="busy"
        />
      </UFormField>
      <div class="flex flex-wrap justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          icon="i-lucide-eye"
          :disabled="busy || !previewTopic || !hasTitle"
          @click="previewOpen = true"
          >{{ t('marketing.signup.previewAction') }}</UButton
        >
        <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton type="submit" :loading="busy" :disabled="!state.name.trim() || !state.purposeId || !hasTitle">
          {{ t('marketing.save') }}
        </UButton>
      </div>
    </UForm>
  </UCard>
  <MarketingSignupFormPreview
    v-if="previewOpen && previewTopic"
    v-model:open="previewOpen"
    :draft="state"
    :topic="previewTopic"
    :purposes="purposes"
    :initial-language="language"
  />
</template>
