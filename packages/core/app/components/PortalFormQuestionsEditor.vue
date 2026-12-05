<script setup lang="ts">
import type { PortalLanguage as Locale } from '../../shared/languages'
import { formQuestionTypes, maxFormQuestions, type FormQuestion } from '../../shared/forms'

const props = defineProps<{ language: Locale; allowConsent?: boolean; requiredHelp?: string; yesNoLabel?: string }>()
const questions = defineModel<FormQuestion[]>({ required: true })
const { t } = useI18n()
const types = computed(() =>
  formQuestionTypes
    .filter(
      (value) => value !== 'marketing' || props.allowConsent || questions.value.some((q) => q.type === 'marketing')
    )
    .map((value) => ({
      value,
      label: value === 'marketing' && props.yesNoLabel ? props.yesNoLabel : t(`forms.${value}`)
    }))
)
const blankOption = () => ({ id: crypto.randomUUID(), label: { en: '', nl: '' } })
function addQuestion() {
  questions.value.push({ ...blankOption(), type: 'short', required: false })
}
function changeType(index: number, type: FormQuestion['type']) {
  const question = questions.value[index]!
  const base = { id: question.id, label: question.label, required: question.required }
  if (type === 'marketing') {
    questions.value[index] = {
      ...base,
      type,
      required: false,
      segmentId: question.type === 'marketing' ? question.segmentId : null,
      purposeId: question.type === 'marketing' ? question.purposeId : null
    }
  } else if (type === 'choice' || type === 'multiple') {
    questions.value[index] = {
      ...base,
      type,
      options: 'options' in question ? question.options : [blankOption(), blankOption()]
    }
  } else if (type === 'slider') {
    questions.value[index] = {
      ...base,
      type,
      scale: question.type === 'slider' ? question.scale : { min: 0, max: 10, step: 1 }
    }
  } else {
    questions.value[index] = { ...base, type }
  }
}

function move(index: number, delta: number) {
  const destination = index + delta
  if (destination >= 0 && destination < questions.value.length) {
    const [question] = questions.value.splice(index, 1)
    questions.value.splice(destination, 0, question!)
  }
}
</script>

<template>
  <UFormField name="questions" :label="t('forms.questions')">
    <p v-if="requiredHelp" class="mb-2 text-sm text-muted">{{ requiredHelp }}</p>
    <div
      v-for="(question, index) in questions"
      :key="question.id"
      class="mb-3 space-y-3 rounded-lg border border-default p-3"
    >
      <div class="flex flex-wrap items-end justify-between gap-2">
        <UFormField :name="`questions.${index}.type`" :label="t('forms.type')">
          <USelect :model-value="question.type" :items="types" @update:model-value="changeType(index, $event)" />
        </UFormField>
        <UFormField v-if="question.type !== 'marketing'" :name="`questions.${index}.required`">
          <UCheckbox v-model="question.required" :label="t('forms.required')" />
        </UFormField>
        <div class="flex">
          <UButton
            icon="i-lucide-arrow-up"
            color="neutral"
            variant="ghost"
            :disabled="index === 0"
            :aria-label="t('forms.moveUp')"
            @click="move(index, -1)"
          />
          <UButton
            icon="i-lucide-arrow-down"
            color="neutral"
            variant="ghost"
            :disabled="index === questions.length - 1"
            :aria-label="t('forms.moveDown')"
            @click="move(index, 1)"
          />
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            :aria-label="t('forms.remove')"
            @click="questions.splice(index, 1)"
          />
        </div>
      </div>
      <UFormField
        :key="language"
        :name="`questions.${index}.label.${language}`"
        :label="t('forms.questionLabel')"
        required
      >
        <PortalMarkdownEditor v-model="question.label[language]" :rows="3" />
      </UFormField>
      <template v-if="question.type === 'choice' || question.type === 'multiple'">
        <UFormField :name="`questions.${index}.options`" :label="t('forms.options')">
          <div v-for="(option, item) in question.options" :key="option.id" class="mb-2 flex items-end gap-2">
            <UFormField
              :key="language"
              :name="`questions.${index}.options.${item}.label.${language}`"
              :label="t('forms.optionLabel')"
              class="flex-1"
              required
            >
              <UInput v-model="option.label[language]" class="w-full" />
            </UFormField>
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              :disabled="question.options.length <= 2"
              :aria-label="t('forms.remove')"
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
            {{ t('forms.addOption') }}
          </UButton>
        </UFormField>
      </template>
      <div v-else-if="question.type === 'slider'" class="grid gap-3 sm:grid-cols-3">
        <UFormField :name="`questions.${index}.scale.min`" :label="t('forms.sliderMin')" required>
          <UInput v-model.number="question.scale.min" type="number" class="w-full" />
        </UFormField>
        <UFormField :name="`questions.${index}.scale.max`" :label="t('forms.sliderMax')" required>
          <UInput v-model.number="question.scale.max" type="number" class="w-full" />
        </UFormField>
        <UFormField :name="`questions.${index}.scale.step`" :label="t('forms.sliderStep')" required>
          <UInput v-model.number="question.scale.step" type="number" class="w-full" />
        </UFormField>
      </div>
      <slot v-else-if="question.type === 'marketing'" name="consent" :question="question" :index="index" />
    </div>
    <UButton
      icon="i-lucide-plus"
      color="neutral"
      variant="outline"
      size="sm"
      :disabled="questions.length >= maxFormQuestions"
      @click="addQuestion"
    >
      {{ t('forms.addQuestion') }}
    </UButton>
  </UFormField>
</template>
