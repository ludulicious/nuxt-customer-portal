<script setup lang="ts">
import type { CheckoutTriggerForm, SignupFormOption } from '../../shared/types'
import type { WorkflowTrigger } from '../../shared/validation'

const props = defineProps<{
  forms: CheckoutTriggerForm[]
  signupForms: SignupFormOption[]
  purposeId: string
  busy: boolean
}>()
const triggers = defineModel<WorkflowTrigger[]>({ required: true })
const signupFormIds = defineModel<string[]>('signupFormIds', { required: true })
const { t, locale } = useI18n()
const canAdd = computed(() =>
  props.forms.some(
    (form) => !form.archived && form.questions.some((question) => question.purposeId === props.purposeId)
  )
)
const signupOptions = computed(() =>
  props.signupForms.filter((form) => form.purposeId === props.purposeId || signupFormIds.value.includes(form.id))
)
function formOptions(trigger: WorkflowTrigger) {
  return props.forms
    .filter(
      (form) =>
        form.id === trigger.formId ||
        (!form.archived && form.questions.some((question) => question.purposeId === props.purposeId))
    )
    .map((form) => ({
      value: form.id,
      label: form.archived ? t('marketing.archivedTriggerForm', { name: form.name }) : form.name,
      disabled: form.archived
    }))
}
function questionOptions(trigger: WorkflowTrigger) {
  const form = props.forms.find((item) => item.id === trigger.formId)
  const language = locale.value === 'nl' ? 'nl' : 'en'
  return (form?.questions ?? [])
    .filter((question) => question.purposeId === props.purposeId || question.id === trigger.questionId)
    .map((question) => ({
      value: question.id,
      label: question.label[language] || question.label[language === 'en' ? 'nl' : 'en'],
      disabled: question.purposeId !== props.purposeId
    }))
}
function selectForm(trigger: WorkflowTrigger, formId: string) {
  trigger.formId = formId
  trigger.questionId = ''
}
</script>

<template>
  <div class="space-y-3 rounded-lg bg-primary/5 p-4 ring-1 ring-inset ring-primary/25">
    <div class="flex gap-3">
      <UIcon name="i-lucide-zap" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <h3 class="font-semibold">{{ t('marketing.startTriggers') }}</h3>
        <p class="text-sm text-muted">{{ t('marketing.startTriggersHelp') }}</p>
      </div>
    </div>
    <UFormField name="triggers">
      <p v-if="!triggers.length && !signupFormIds.length" class="text-sm text-muted">
        {{ t('marketing.manualTriggerHelp') }}
      </p>
      <div
        v-for="(trigger, index) in triggers"
        :key="index"
        class="mt-3 space-y-3 rounded-lg border border-default bg-default p-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">{{ t('marketing.checkoutSignupTrigger') }}</span>
          <UButton
            type="button"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            :aria-label="t('marketing.removeStartTrigger')"
            :disabled="busy"
            @click="triggers.splice(index, 1)"
          />
        </div>
        <UFormField :name="'triggers.' + index + '.formId'" :label="t('marketing.triggerForm')" required>
          <USelectMenu
            :model-value="trigger.formId"
            :items="formOptions(trigger)"
            :placeholder="t('marketing.chooseTriggerForm')"
            :aria-label="t('marketing.triggerForm')"
            value-key="value"
            class="w-full"
            @update:model-value="selectForm(trigger, $event)"
          />
        </UFormField>
        <UFormField :name="'triggers.' + index + '.questionId'" :label="t('marketing.triggerQuestion')" required>
          <USelectMenu
            v-model="trigger.questionId"
            :items="questionOptions(trigger)"
            :placeholder="t('marketing.chooseTriggerQuestion')"
            :aria-label="t('marketing.triggerQuestion')"
            :disabled="!trigger.formId || forms.find((form) => form.id === trigger.formId)?.archived"
            value-key="value"
            class="w-full"
          />
        </UFormField>
      </div>
    </UFormField>
    <UButton
      type="button"
      variant="outline"
      color="neutral"
      icon="i-lucide-plus"
      :disabled="!canAdd || busy || triggers.length >= 40"
      @click="triggers.push({ type: 'checkout-opt-in', formId: '', questionId: '' })"
    >
      {{ t('marketing.addStartTrigger') }}
    </UButton>
    <p v-if="!canAdd && !signupFormIds.length" class="text-sm text-muted">
      {{ t('marketing.noTriggerForms') }}
      <NuxtLink to="/admin/products/checkout-forms" class="font-medium text-primary underline">
        {{ t('marketing.openCheckoutForms') }}
      </NuxtLink>
    </p>
    <UFormField
      name="signupFormIds"
      :label="t('marketing.signup.forms')"
      :description="t('marketing.signup.triggerHelp')"
    >
      <USelectMenu
        v-model="signupFormIds"
        :items="signupOptions"
        value-key="id"
        label-key="name"
        :aria-label="t('marketing.signup.forms')"
        :disabled="busy || !signupOptions.length"
        :placeholder="t('marketing.signup.chooseForms')"
        multiple
        class="w-full"
      />
    </UFormField>
  </div>
</template>
