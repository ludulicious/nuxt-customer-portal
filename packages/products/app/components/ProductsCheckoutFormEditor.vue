<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { Locale } from '../../shared/types'
import {
  checkoutFormSchemaFor,
  type CheckoutFormInput,
  type CheckoutMarketingOptions
} from '../../shared/checkout-forms'

const props = defineProps<{
  initial: CheckoutFormInput
  editing: boolean
  marketing: CheckoutMarketingOptions | null
  busy: boolean
  languages: Locale[]
  defaultLocale: Locale
}>()
const emit = defineEmits<{ save: [form: CheckoutFormInput]; cancel: [] }>()
const { t } = useI18n()
const state = reactive<CheckoutFormInput>(JSON.parse(JSON.stringify(props.initial)))
const schema = useProductFormSchema(
  computed(() =>
    checkoutFormSchemaFor(props.languages).superRefine((form, ctx) => {
      if (props.marketing) {
        form.questions.forEach((question, index) => {
          if (question.type === 'marketing' && !question.purposeId) {
            ctx.addIssue({ code: 'custom', path: ['questions', index, 'purposeId'], message: 'required' })
          }
        })
      }
    })
  ),
  (issue) => {
    if (issue.code === 'custom' && issue.path.at(-2) === 'scale') {
      return t(issue.path.at(-1) === 'max' ? 'forms.sliderInvalidMax' : 'forms.sliderInvalidStep')
    }
  }
)
const selectedLanguage = ref(props.defaultLocale)
const languages = computed(() => [
  props.defaultLocale,
  ...props.languages.filter((value) => value !== props.defaultLocale)
])
const languageOptions = computed(() =>
  languages.value.map((value) => portalLanguages.find((item) => item.value === value)!)
)
const previewOpen = ref(false)
const previewButton = useTemplateRef('previewButton')
watch(previewOpen, async (open) => {
  if (!open) {
    await nextTick()
    previewButton.value?.$el.focus()
  }
})
function choices(items: { id: string; name: string }[], selected: string | null) {
  const options = items.map((item) => ({ value: item.id, label: item.name }))
  if (selected && !items.some((item) => item.id === selected)) {
    options.unshift({ value: selected, label: t('products.checkoutForms.unavailable') })
  }
  return [{ value: 'none', label: t('products.checkoutForms.none') }, ...options]
}
const root = useTemplateRef<HTMLElement>('root')
async function showInvalidLanguage(event: { errors: Array<{ name?: string }> }) {
  const first = event.errors[0]?.name
  const language = first?.match(/\.label\.(en|nl)$/)?.[1]
  if (language === 'en' || language === 'nl') {
    selectedLanguage.value = language
  }
  await nextTick()
  const invalid = root.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  invalid?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  invalid?.focus({ preventScroll: true })
}
onMounted(async () => {
  await nextTick()
  const el = root.value
  if (el) {
    el.scrollIntoView({ block: el.offsetHeight < window.innerHeight - 120 ? 'center' : 'start', behavior: 'smooth' })
    el.querySelector('input')?.focus({ preventScroll: true })
  }
})
</script>

<template>
  <div ref="root" class="scroll-mt-20" @keydown.esc.stop="emit('cancel')">
    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <h2 class="font-semibold">{{ t(editing ? 'products.checkoutForms.edit' : 'products.checkoutForms.new') }}</h2>
          <UButton
            icon="i-lucide-x"
            variant="ghost"
            color="neutral"
            :aria-label="t('products.cancel')"
            :disabled="busy"
            @click="emit('cancel')"
          />
        </div>
      </template>
      <UForm
        :schema="schema"
        :state="state"
        :validate-on="['input']"
        novalidate
        class="space-y-4"
        @submit="emit('save', $event.data)"
        @error="showInvalidLanguage"
      >
        <UFormField name="name" :label="t('products.checkoutForms.name')" required>
          <UInput v-model="state.name" class="w-full" />
        </UFormField>
        <UTabs
          v-model="selectedLanguage"
          :items="languageOptions"
          variant="link"
          :content="false"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
        <PortalFormQuestionsEditor
          v-model="state.questions"
          :language="selectedLanguage"
          :allow-consent="!!marketing"
          :required-help="t('products.checkoutForms.requiredHelp')"
        >
          <template #consent="{ question, index }">
            <p class="text-sm text-muted">{{ t('products.checkoutForms.marketingQuestionHelp') }}</p>
            <UFormField :name="`questions.${index}.purposeId`" :label="t('products.checkoutForms.purpose')" required>
              <USelectMenu
                :model-value="question.purposeId ?? undefined"
                :items="choices(marketing?.purposes ?? [], question.purposeId ?? null).slice(1)"
                value-key="value"
                :placeholder="t('products.checkoutForms.choosePurpose')"
                :aria-label="t('products.checkoutForms.purpose')"
                :disabled="!marketing"
                class="w-full sm:w-72"
                @update:model-value="question.purposeId = $event"
              />
              <template v-if="marketing && !marketing.purposes.length" #help>
                <NuxtLink to="/admin/marketing/purposes" class="text-primary underline">
                  {{ t('products.checkoutForms.managePurposes') }}
                </NuxtLink>
              </template>
            </UFormField>
            <UFormField :name="`questions.${index}.segmentId`" :label="t('products.checkoutForms.segment')">
              <USelect
                :model-value="question.segmentId || 'none'"
                :items="choices(marketing?.segments ?? [], question.segmentId)"
                :disabled="!marketing"
                class="w-full sm:w-auto"
                @update:model-value="question.segmentId = $event === 'none' ? null : $event"
              />
            </UFormField>
          </template>
        </PortalFormQuestionsEditor>
        <div class="flex flex-wrap justify-end gap-2">
          <UButton
            ref="previewButton"
            type="button"
            color="neutral"
            variant="outline"
            icon="i-lucide-eye"
            :disabled="busy"
            @click="previewOpen = true"
          >
            {{ t('products.checkoutForms.preview') }}
          </UButton>
          <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
            t('products.cancel')
          }}</UButton>
          <UButton type="submit" :loading="busy">{{ t('products.save') }}</UButton>
        </div>
      </UForm>
    </UCard>
  </div>
  <UModal
    v-if="previewOpen"
    v-model:open="previewOpen"
    :title="t('products.checkoutForms.preview')"
    :description="t('products.checkoutForms.previewDescription')"
  >
    <template #body>
      <ProductsCheckoutFormPreview :draft="state" :languages="languages" :initial-language="selectedLanguage" />
    </template>
  </UModal>
</template>
