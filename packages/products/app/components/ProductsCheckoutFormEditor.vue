<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { Locale } from '../../shared/types'
import {
  checkoutFormSchemaFor,
  checkoutQuestionTypes,
  maxCheckoutQuestions,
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
      return t(
        issue.path.at(-1) === 'max'
          ? 'products.checkoutForms.sliderInvalidMax'
          : 'products.checkoutForms.sliderInvalidStep'
      )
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
const types = computed(() =>
  checkoutQuestionTypes
    .filter((value) => value !== 'marketing' || props.marketing || state.questions.some((q) => q.type === 'marketing'))
    .map((value) => ({
      value,
      label: t(`products.checkoutForms.${value}`)
    }))
)
const blankOption = () => ({ id: crypto.randomUUID(), label: { en: '', nl: '' } })
function addQuestion() {
  state.questions.push({ ...blankOption(), type: 'short', required: false })
}
function changeType(index: number, type: CheckoutFormInput['questions'][number]['type']) {
  const question = state.questions[index]!
  const base = { id: question.id, label: question.label, required: question.required }
  if (type === 'marketing') {
    state.questions[index] = {
      ...base,
      type,
      required: false,
      segmentId: question.type === 'marketing' ? question.segmentId : null,
      purposeId: question.type === 'marketing' ? question.purposeId : null
    }
  } else if (type === 'choice' || type === 'multiple') {
    state.questions[index] = {
      ...base,
      type,
      options: 'options' in question ? question.options : [blankOption(), blankOption()]
    }
  } else if (type === 'slider') {
    state.questions[index] = {
      ...base,
      type,
      scale: question.type === 'slider' ? question.scale : { min: 0, max: 10, step: 1 }
    }
  } else {
    state.questions[index] = { ...base, type }
  }
}

function move(index: number, delta: number) {
  const destination = index + delta
  if (destination >= 0 && destination < state.questions.length) {
    const [question] = state.questions.splice(index, 1)
    state.questions.splice(destination, 0, question!)
  }
}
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
        <UFormField name="questions" :label="t('products.checkoutForms.questions')">
          <p class="mb-2 text-sm text-muted">{{ t('products.checkoutForms.requiredHelp') }}</p>
          <div
            v-for="(question, index) in state.questions"
            :key="question.id"
            class="mb-3 space-y-3 rounded-lg border border-default p-3"
          >
            <div class="flex flex-wrap items-end justify-between gap-2">
              <UFormField :name="`questions.${index}.type`" :label="t('products.checkoutForms.type')">
                <USelect :model-value="question.type" :items="types" @update:model-value="changeType(index, $event)" />
              </UFormField>
              <UFormField v-if="question.type !== 'marketing'" :name="`questions.${index}.required`">
                <UCheckbox v-model="question.required" :label="t('products.checkoutForms.required')" />
              </UFormField>
              <div class="flex">
                <UButton
                  icon="i-lucide-arrow-up"
                  color="neutral"
                  variant="ghost"
                  :disabled="index === 0"
                  :aria-label="t('products.checkoutForms.moveUp')"
                  @click="move(index, -1)"
                />
                <UButton
                  icon="i-lucide-arrow-down"
                  color="neutral"
                  variant="ghost"
                  :disabled="index === state.questions.length - 1"
                  :aria-label="t('products.checkoutForms.moveDown')"
                  @click="move(index, 1)"
                />
                <UButton
                  icon="i-lucide-x"
                  color="neutral"
                  variant="ghost"
                  :aria-label="t('products.checkoutForms.remove')"
                  @click="state.questions.splice(index, 1)"
                />
              </div>
            </div>
            <UFormField
              :key="selectedLanguage"
              :name="`questions.${index}.label.${selectedLanguage}`"
              :label="t('products.checkoutForms.questionLabel')"
              required
            >
              <PortalMarkdownEditor v-model="question.label[selectedLanguage]" :rows="3" />
            </UFormField>
            <template v-if="question.type === 'choice' || question.type === 'multiple'">
              <UFormField :name="`questions.${index}.options`" :label="t('products.checkoutForms.options')">
                <div v-for="(option, item) in question.options" :key="option.id" class="mb-2 flex items-end gap-2">
                  <UFormField
                    :key="selectedLanguage"
                    :name="`questions.${index}.options.${item}.label.${selectedLanguage}`"
                    :label="t('products.checkoutForms.optionLabel')"
                    class="flex-1"
                    required
                  >
                    <UInput v-model="option.label[selectedLanguage]" class="w-full" />
                  </UFormField>
                  <UButton
                    icon="i-lucide-x"
                    color="neutral"
                    variant="ghost"
                    :disabled="question.options.length <= 2"
                    :aria-label="t('products.checkoutForms.remove')"
                    @click="question.options.splice(item, 1)"
                  />
                </div>
                <UButton
                  color="neutral"
                  variant="outline"
                  size="sm"
                  :disabled="question.options.length >= 20"
                  @click="question.options.push(blankOption())"
                >
                  {{ t('products.checkoutForms.addOption') }}
                </UButton>
              </UFormField>
            </template>
            <div v-else-if="question.type === 'slider'" class="grid gap-3 sm:grid-cols-3">
              <UFormField
                :name="`questions.${index}.scale.min`"
                :label="t('products.checkoutForms.sliderMin')"
                required
              >
                <UInput v-model.number="question.scale.min" type="number" class="w-full" />
              </UFormField>
              <UFormField
                :name="`questions.${index}.scale.max`"
                :label="t('products.checkoutForms.sliderMax')"
                required
              >
                <UInput v-model.number="question.scale.max" type="number" class="w-full" />
              </UFormField>
              <UFormField
                :name="`questions.${index}.scale.step`"
                :label="t('products.checkoutForms.sliderStep')"
                required
              >
                <UInput v-model.number="question.scale.step" type="number" class="w-full" />
              </UFormField>
            </div>
            <template v-else-if="question.type === 'marketing'">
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
          </div>
          <UButton
            icon="i-lucide-plus"
            color="neutral"
            variant="outline"
            size="sm"
            :disabled="state.questions.length >= maxCheckoutQuestions"
            @click="addQuestion"
          >
            {{ t('products.checkoutForms.addQuestion') }}
          </UButton>
        </UFormField>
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
