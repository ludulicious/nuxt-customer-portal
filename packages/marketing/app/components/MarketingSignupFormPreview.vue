<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { Locale, PublicSignupForm, Purpose } from '../../shared/types'
import type { SignupFormInput } from '../../shared/validation'

const props = defineProps<{
  draft: SignupFormInput
  topic: Pick<Purpose, 'label' | 'name'>
  purposes: Pick<Purpose, 'id' | 'label'>[]
  initialLanguage: Locale
}>()
const open = defineModel<boolean>('open', { required: true })
const { t, loadLocaleMessages } = useI18n()
const { previewCheckoutForm } = useProducts()
const languages = computed(() =>
  portalLanguages.filter(({ value }) => value === props.initialLanguage || !!props.draft.copy[value]?.title)
)
const language = ref(props.initialLanguage)
const hasTranslation = computed(() => !!props.draft.copy[language.value]?.title)
const form = shallowRef<PublicSignupForm>()
const failed = ref(false)

watch(
  language,
  async (locale, _, onCleanup) => {
    form.value = undefined
    failed.value = false
    if (!props.draft.copy[locale]?.title) {
      return
    }
    const request = new AbortController()
    onCleanup(() => request.abort())
    try {
      await loadLocaleMessages(locale)
      const label = (copy: Record<Locale, string>, key: string, index: number) => ({
        en: '',
        nl: '',
        [locale]: copy[locale].trim() || t(key, { number: index + 1 }, { locale })
      })
      const questions = (props.draft.questions ?? []).map((question, index) => {
        const questionLabel = label(question.label, 'marketing.unnamedQuestion', index)
        return question.type === 'choice' || question.type === 'multiple'
          ? {
              ...question,
              label: questionLabel,
              options: question.options.map((option, index) => ({
                ...option,
                label: label(option.label, 'marketing.unnamedOption', index)
              }))
            }
          : { ...question, label: questionLabel }
      })
      const preview = await previewCheckoutForm({ locale, questions }, request.signal)
      if (!request.signal.aborted) {
        const consentTopics = new Map(
          questions.flatMap((question) =>
            question.type === 'marketing'
              ? ([[question.id, props.purposes.find(({ id }) => id === question.purposeId)?.label[locale]]] as const)
              : []
          )
        )
        form.value = {
          ...props.draft.copy[locale],
          locale,
          languages: languages.value.map(({ value }) => value),
          revision: 1,
          questions: preview.questions.map((question) =>
            question.type === 'marketing' ? { ...question, purposeLabel: consentTopics.get(question.id) } : question
          ),
          topic: props.topic.label[locale] || props.topic.name
        }
      }
    } catch {
      if (!request.signal.aborted) {
        failed.value = true
      }
    }
  },
  { immediate: true }
)
</script>

<template>
  <UModal
    v-if="open"
    v-model:open="open"
    :title="t('marketing.signup.preview')"
    :description="t('marketing.signup.previewHelp')"
  >
    <template #body>
      <div class="space-y-4">
        <UTabs v-if="languages.length > 1" v-model="language" :items="languages" :content="false" variant="link" />
        <p v-if="!hasTranslation" class="text-sm text-muted">{{ t('marketing.translationMissing') }}</p>
        <MarketingAlert v-else-if="failed" color="error" :title="t('marketing.signup.previewFailed')" />
        <template v-else-if="form">
          <div>
            <h3 class="text-lg font-semibold">{{ form.title }}</h3>
            <p v-if="form.description" class="mt-1 whitespace-pre-line text-sm text-muted">{{ form.description }}</p>
          </div>
          <MarketingSignupFields :key="language" :form="form" preview />
        </template>
        <USkeleton v-else class="h-24" />
      </div>
    </template>
  </UModal>
</template>
