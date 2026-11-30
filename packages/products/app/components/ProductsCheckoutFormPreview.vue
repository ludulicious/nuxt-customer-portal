<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { checkoutThemeStyle } from '../../shared/checkout-appearance'
import type { CheckoutAnswer, CheckoutFormInput, CheckoutFormPreview } from '../../shared/checkout-forms'
import type { Locale } from '../../shared/types'

const props = defineProps<{
  draft: CheckoutFormInput
  languages: Locale[]
  initialLanguage: Locale
}>()
const { t, loadLocaleMessages } = useI18n()
const { previewCheckoutForm } = useProducts()
const language = ref(props.initialLanguage)
const languageOptions = computed(() =>
  props.languages.map((value) => portalLanguages.find((item) => item.value === value)!)
)
const preview = shallowRef<CheckoutFormPreview>()
const pending = ref(true)
const error = ref<'previewInvalid' | 'previewError'>()
const retry = ref(0)
const answers = ref<Record<string, CheckoutAnswer | undefined>>({})
const optIn = ref(false)

watch(
  [language, retry],
  async ([locale], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    pending.value = true
    error.value = undefined
    preview.value = undefined
    answers.value = {}
    optIn.value = false
    try {
      const [result] = await Promise.all([
        previewCheckoutForm(
          { locale, questions: props.draft.questions, optInWording: props.draft.marketing?.wording ?? null },
          controller.signal
        ),
        loadLocaleMessages(locale)
      ])
      if (!controller.signal.aborted) {
        preview.value = result
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        error.value = (cause as { statusCode?: number }).statusCode === 400 ? 'previewInvalid' : 'previewError'
      }
    } finally {
      if (!controller.signal.aborted) {
        pending.value = false
      }
    }
  },
  { immediate: true }
)
</script>

<template>
  <div class="space-y-4">
    <UTabs
      v-model="language"
      :items="languageOptions"
      :aria-label="t('products.checkoutForms.previewLanguage')"
      variant="link"
      :content="false"
      :ui="{ list: 'justify-start', trigger: 'grow-0' }"
    />
    <p v-if="pending" role="status" class="flex items-center gap-2 text-sm text-muted">
      <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" aria-hidden="true" />
      {{ t('products.checkoutForms.previewLoading') }}
    </p>
    <UAlert
      v-else-if="error"
      color="error"
      variant="soft"
      :description="t(`products.checkoutForms.${error}`)"
      :actions="
        error === 'previewError' ? [{ label: t('products.checkoutForms.previewRetry'), onClick: () => retry++ }] : []
      "
    />
    <div
      v-else-if="preview && (preview.questions.length || preview.optInWording)"
      class="checkout-theme billing-form"
      :style="checkoutThemeStyle(preview.appearance)"
      :lang="language"
    >
      <ProductsCheckoutQuestion
        v-for="question in preview.questions"
        :key="question.id"
        v-model="answers[question.id]"
        :question="question"
        :theme="preview.markdownStyle"
        :locale="language"
      />
      <UFormField v-if="preview.optInWording" name="optIn">
        <UCheckbox v-model="optIn" :label="preview.optInWording" />
      </UFormField>
    </div>
    <p v-else class="text-sm text-muted">{{ t('products.checkoutForms.previewEmpty') }}</p>
  </div>
</template>

<style scoped src="../assets/css/checkout-form.css"></style>
