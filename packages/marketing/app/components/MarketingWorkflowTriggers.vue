<script setup lang="ts">
import type { FormQuestion } from '@nuxt-customer-portal/core/shared/forms'
import type { CheckoutTriggerForm, SignupFormOption } from '../../shared/types'
import type { SignupTrigger, WorkflowTrigger } from '../../shared/validation'
import { signupFormHasPurpose } from '../../shared/signup-form'

const props = defineProps<{
  purposes: { id: string; name: string }[]
  requirePurpose: boolean
  forms: CheckoutTriggerForm[]
  signupForms: SignupFormOption[]
  busy: boolean
}>()
const purposeId = defineModel<string>('purposeId', { required: true })
const triggers = defineModel<WorkflowTrigger[]>({ required: true })
const signupTriggers = defineModel<SignupTrigger[]>('signupTriggers', { required: true })
const purposeOptions = computed(() => props.purposes.map((purpose) => ({ value: purpose.id, label: purpose.name })))
const signupFormIds = computed({
  get: () => signupTriggers.value.map(({ formId }) => formId),
  set: (formIds: string[]) => {
    signupTriggers.value = formIds.map(
      (formId) => signupTriggers.value.find((trigger) => trigger.formId === formId) ?? { formId, condition: null }
    )
  }
})
const { t, locale } = useI18n()
const language = computed(() => (locale.value === 'nl' ? 'nl' : 'en'))
const canAdd = computed(() =>
  props.forms.some(
    (form) => !form.archived && form.questions.some((question) => question.purposeId === purposeId.value)
  )
)
const signupOptions = computed(() =>
  props.signupForms.filter(
    (form) => signupFormHasPurpose(form, purposeId.value) || signupFormIds.value.includes(form.id)
  )
)
function formOptions(trigger: WorkflowTrigger) {
  return props.forms
    .filter(
      (form) =>
        form.id === trigger.formId ||
        (!form.archived && form.questions.some((question) => question.purposeId === purposeId.value))
    )
    .map((form) => ({
      value: form.id,
      label: form.archived ? t('marketing.archivedTriggerForm', { name: form.name }) : form.name,
      disabled: form.archived
    }))
}
function questionOptions(trigger: WorkflowTrigger) {
  const form = props.forms.find((item) => item.id === trigger.formId)
  return (form?.questions ?? [])
    .filter((question) => question.purposeId === purposeId.value || question.id === trigger.questionId)
    .map((question, index) => ({
      value: question.id,
      label: question.label[language.value] || t('marketing.unnamedQuestion', { number: index + 1 }),
      disabled: question.purposeId !== purposeId.value
    }))
}
function signupQuestions(trigger: SignupTrigger) {
  return props.signupForms.find(({ id }) => id === trigger.formId)?.questions ?? []
}
function ruleQuestion(trigger: SignupTrigger) {
  return signupQuestions(trigger).find(({ id }) => id === trigger.condition?.questionId)
}
function ruleOptions(trigger: SignupTrigger) {
  return [
    { value: 'any', label: t('marketing.signup.anyAnswer') },
    ...signupQuestions(trigger)
      .filter((question) => question.type !== 'marketing' || !question.purposeId)
      .map(({ id, label }, index) => ({
        value: id,
        label: label[language.value] || t('marketing.unnamedQuestion', { number: index + 1 })
      }))
  ]
}
function selectRule(trigger: SignupTrigger, questionId: string) {
  const question = signupQuestions(trigger).find(({ id }) => id === questionId)
  if (question) {
    const value =
      question.type === 'checkbox' || question.type === 'marketing'
        ? true
        : question.type === 'slider'
          ? question.scale.min
          : ''
    trigger.condition = { questionId, value }
  } else {
    trigger.condition = null
  }
}
function answers(question?: FormQuestion) {
  if (question?.type === 'choice' || question?.type === 'multiple') {
    return question.options.map(({ id, label }, index) => ({
      value: id,
      label: label[language.value] || t('marketing.unnamedOption', { number: index + 1 })
    }))
  }
  return [
    { value: 'yes', label: t('forms.yes') },
    { value: 'no', label: t('forms.no'), disabled: !!question?.required }
  ]
}
function selectForm(trigger: WorkflowTrigger, formId: string) {
  trigger.formId = formId
  trigger.questionId = ''
}
function removeSignupTrigger(formId: string) {
  signupTriggers.value = signupTriggers.value.filter((trigger) => trigger.formId !== formId)
}
</script>

<template>
  <div class="space-y-4 rounded-lg bg-primary/5 p-4 ring-1 ring-inset ring-primary/25">
    <div class="flex gap-3">
      <UIcon name="i-lucide-zap" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <h3 class="font-semibold">{{ t('marketing.startTriggers') }}</h3>
        <p class="text-sm text-muted">{{ t('marketing.startTriggersHelp') }}</p>
      </div>
    </div>

    <MarketingAlert v-if="!purposes.length" color="warning" :title="t('marketing.purposeRequired')">
      <template #actions>
        <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/purposes">{{
          t('marketing.purposes')
        }}</UButton>
      </template>
    </MarketingAlert>
    <UFormField
      v-else
      name="purposeId"
      :label="t('marketing.purpose')"
      :description="t('marketing.workflowPurposeHelp')"
      :required="requirePurpose"
    >
      <USelectMenu
        v-model="purposeId"
        :items="purposeOptions"
        value-key="value"
        :placeholder="t('marketing.choosePurpose')"
        :aria-label="t('marketing.purpose')"
        :disabled="busy"
        class="w-full"
      />
    </UFormField>

    <div
      v-if="purposes.length || triggers.length || signupFormIds.length"
      class="space-y-3 border-t border-primary/15 pt-4"
    >
      <div>
        <h4 class="text-sm font-semibold">{{ t('marketing.automaticTriggers') }}</h4>
        <p class="text-xs text-muted">{{ t('marketing.automaticTriggersHelp') }}</p>
      </div>

      <p v-if="!purposeId && !triggers.length && !signupFormIds.length" class="text-sm text-muted">
        {{ t('marketing.choosePurposeForTriggers') }}
      </p>

      <template v-else>
        <UFormField
          name="signupTriggers"
          :label="t('marketing.signup.forms')"
          :description="t('marketing.signup.triggerHelp')"
        >
          <USelectMenu
            v-if="signupOptions.length"
            v-model="signupFormIds"
            :items="signupOptions"
            value-key="id"
            label-key="name"
            :aria-label="t('marketing.signup.forms')"
            :disabled="busy"
            :placeholder="t('marketing.signup.chooseForms')"
            multiple
            class="w-full"
          />
          <p v-else class="text-sm text-muted">
            {{ t('marketing.signup.noTriggerForms') }}
            <NuxtLink to="/admin/marketing/signup-forms" class="font-medium text-primary underline">
              {{ t('marketing.signup.openForms') }}
            </NuxtLink>
          </p>
        </UFormField>

        <div
          v-for="(trigger, index) in signupTriggers"
          :key="trigger.formId"
          class="space-y-3 rounded-lg border border-default bg-default p-3"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-medium">{{ signupForms.find(({ id }) => id === trigger.formId)?.name }}</p>
            <UButton
              type="button"
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="xs"
              :aria-label="t('marketing.removeStartTrigger')"
              :disabled="busy"
              @click="removeSignupTrigger(trigger.formId)"
            />
          </div>
          <UFormField :name="`signupTriggers.${index}.condition.questionId`" :label="t('marketing.signup.matchField')">
            <USelect
              :model-value="trigger.condition?.questionId ?? 'any'"
              :items="ruleOptions(trigger)"
              :disabled="busy"
              class="w-full"
              @update:model-value="selectRule(trigger, $event)"
            />
          </UFormField>
          <UFormField
            v-if="trigger.condition"
            :name="`signupTriggers.${index}.condition.value`"
            :label="
              t(
                ruleQuestion(trigger)?.type === 'multiple'
                  ? 'marketing.signup.includesAnswer'
                  : 'marketing.signup.matchAnswer'
              )
            "
            required
          >
            <USelect
              v-if="ruleQuestion(trigger)?.type === 'checkbox' || ruleQuestion(trigger)?.type === 'marketing'"
              :model-value="trigger.condition.value === true ? 'yes' : 'no'"
              :items="answers(ruleQuestion(trigger))"
              :disabled="busy"
              class="w-full"
              @update:model-value="trigger.condition.value = $event === 'yes'"
            />
            <USelect
              v-else-if="['choice', 'multiple'].some((type) => type === ruleQuestion(trigger)?.type)"
              :model-value="String(trigger.condition.value)"
              :items="answers(ruleQuestion(trigger))"
              :placeholder="t('marketing.signup.chooseAnswer')"
              :disabled="busy"
              class="w-full"
              @update:model-value="trigger.condition.value = $event"
            />
            <UInput
              v-else-if="ruleQuestion(trigger)?.type === 'slider'"
              :model-value="String(trigger.condition.value)"
              type="number"
              :disabled="busy"
              class="w-full"
              @update:model-value="trigger.condition.value = $event === '' ? '' : Number($event)"
            />
            <UInput
              v-else
              :model-value="String(trigger.condition.value)"
              :disabled="busy"
              class="w-full"
              @update:model-value="trigger.condition.value = $event"
            />
          </UFormField>
        </div>

        <UFormField name="triggers">
          <div
            v-for="(trigger, index) in triggers"
            :key="index"
            class="mt-3 space-y-3 rounded-lg border border-default bg-default p-3 first:mt-0"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-medium">{{ t('marketing.checkoutSignupTrigger') }}</span>
              <UButton
                type="button"
                icon="i-lucide-x"
                color="neutral"
                variant="ghost"
                size="xs"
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
          v-if="canAdd"
          type="button"
          variant="outline"
          color="neutral"
          icon="i-lucide-plus"
          :disabled="busy || triggers.length >= 40"
          @click="triggers.push({ type: 'checkout-opt-in', formId: '', questionId: '' })"
        >
          {{ t('marketing.addCheckoutTrigger') }}
        </UButton>
        <p v-else-if="purposeId" class="text-sm text-muted">
          {{ t('marketing.noTriggerForms') }}
          <NuxtLink to="/admin/products/checkout-forms" class="font-medium text-primary underline">
            {{ t('marketing.openCheckoutForms') }}
          </NuxtLink>
        </p>

        <p v-if="purposeId && !triggers.length && !signupFormIds.length" class="text-xs text-muted">
          {{ t('marketing.manualTriggerHelp') }}
        </p>
      </template>
    </div>
  </div>
</template>
