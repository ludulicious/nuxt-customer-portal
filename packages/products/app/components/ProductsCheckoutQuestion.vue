<script setup lang="ts">
import type { CheckoutAnswer, PublicCheckoutQuestion } from '../../shared/checkout-forms'
import type { MarkdownStyle } from '../../shared/markdown-style'
import type { Locale } from '../../shared/types'

const props = defineProps<{ question: PublicCheckoutQuestion; theme?: MarkdownStyle; locale?: Locale }>()
const answer = defineModel<CheckoutAnswer | undefined>()
const { t } = useI18n()
const copy = (key: string, values: Record<string, number> = {}) => t(key, values, { locale: props.locale })
const labelId = useId()

const choices = computed(() =>
  props.question.type === 'choice' || props.question.type === 'multiple'
    ? props.question.options.map((option) => ({ value: option.id, label: option.label }))
    : []
)
const text = computed({
  get: () => (typeof answer.value === 'string' ? answer.value : ''),
  set: (value: string) => {
    answer.value = value
  }
})

function setSlider(value: number | number[] | undefined) {
  if (typeof value === 'number') {
    answer.value = value
  }
}
</script>

<template>
  <UFormField :name="`answers.${question.id}`" :required="question.required">
    <div class="mb-2 flex items-start gap-1">
      <div :id="labelId" class="min-w-0">
        <p v-if="question.type === 'marketing' && question.purposeLabel" class="mb-1 text-sm font-medium">
          {{ question.purposeLabel }}
        </p>
        <ProductsMarkdown v-if="question.labelHtml" :html="question.labelHtml" :theme="theme" />
        <span v-else>{{ question.label }}</span>
      </div>
      <span v-if="question.required" aria-hidden="true" class="text-error">*</span>
    </div>
    <UTextarea
      v-if="question.type === 'long'"
      v-model="text"
      :aria-labelledby="labelId"
      :aria-required="question.required"
      class="w-full"
    />
    <USelect
      v-else-if="question.type === 'choice'"
      :model-value="text || 'no-answer'"
      :items="[{ value: 'no-answer', label: copy('products.checkoutForms.selectAnswer') }, ...choices]"
      :aria-labelledby="labelId"
      :aria-required="question.required"
      class="w-full"
      @update:model-value="text = $event === 'no-answer' ? '' : $event"
    />
    <USelectMenu
      v-else-if="question.type === 'multiple'"
      :model-value="Array.isArray(answer) ? answer : []"
      :items="choices"
      value-key="value"
      multiple
      :placeholder="copy('products.checkoutForms.selectAnswers')"
      :search-input="{ placeholder: copy('products.checkoutForms.searchAnswers') }"
      :aria-labelledby="labelId"
      :aria-required="question.required"
      class="w-full"
      @update:model-value="answer = $event"
    >
      <template #empty>{{ copy('products.checkoutForms.noMatchingAnswers') }}</template>
    </USelectMenu>
    <UCheckbox
      v-else-if="question.type === 'checkbox'"
      :model-value="answer === true"
      :label="copy('products.yes')"
      :aria-labelledby="labelId"
      :aria-required="question.required"
      @update:model-value="answer = $event === true"
    />
    <URadioGroup
      v-else-if="question.type === 'marketing'"
      :model-value="typeof answer === 'boolean' ? (answer ? 'yes' : 'no') : undefined"
      :items="[
        { value: 'yes', label: copy('products.yes') },
        { value: 'no', label: copy('products.no') }
      ]"
      :aria-labelledby="labelId"
      orientation="horizontal"
      @update:model-value="answer = $event === 'yes'"
    />
    <div v-else-if="question.type === 'slider'" class="space-y-2">
      <USlider
        role="group"
        :model-value="typeof answer === 'number' ? answer : question.scale.min"
        :min="question.scale.min"
        :max="question.scale.max"
        :step="question.scale.step"
        :aria-labelledby="labelId"
        :aria-required="question.required"
        @update:model-value="setSlider"
      />
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>{{
          copy('products.checkoutForms.sliderRange', { min: question.scale.min, max: question.scale.max })
        }}</span>
        <UButton
          v-if="answer === undefined"
          type="button"
          size="xs"
          color="neutral"
          variant="outline"
          @click="answer = question.scale.min"
        >
          {{ copy('products.checkoutForms.sliderUseValue', { value: question.scale.min }) }}
        </UButton>
        <template v-else>
          <span v-if="typeof answer === 'number'">{{
            copy('products.checkoutForms.sliderValue', { value: answer })
          }}</span>
          <UButton
            v-if="!question.required"
            type="button"
            size="xs"
            color="neutral"
            variant="ghost"
            @click="answer = undefined"
          >
            {{ copy('products.checkoutForms.clearAnswer') }}
          </UButton>
        </template>
      </div>
    </div>
    <UInput v-else v-model="text" :aria-labelledby="labelId" :aria-required="question.required" class="w-full" />
  </UFormField>
</template>
