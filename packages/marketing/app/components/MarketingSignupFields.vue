<script setup lang="ts">
import { formAnswerSchema, type FormAnswer } from '@nuxt-customer-portal/core/shared/forms'
import type { PublicSignupForm } from '../../shared/types'
import { signupConsentText } from '../../shared/signup-form'
import { signupSubmissionSchema, type SignupSubmission } from '../../shared/validation'

const props = defineProps<{
  form: PublicSignupForm
  preview?: boolean
  busy?: boolean
}>()
const emit = defineEmits<{ submit: [input: SignupSubmission] }>()
const { t } = useI18n()
const copy = (key: string) => t(`marketing.signup.${key}`, {}, { locale: props.form.locale })
const state = reactive({ name: '', email: '', answers: {} as Record<string, FormAnswer | undefined> })
const previewComplete = ref(false)
const schema = useProductFormSchema(
  computed(() =>
    signupSubmissionSchema.extend({
      answers: formAnswerSchema(props.form, { required: copy('requiredAnswer'), invalid: copy('invalidAnswer') })
    })
  ),
  (issue) => {
    if (issue.path[0] !== 'answers') {
      return copy(issue.path[0] === 'email' ? 'validEmail' : 'validName')
    }
    return issue.message
  }
)
function submit(input: SignupSubmission) {
  if (props.preview) {
    previewComplete.value = true
    state.name = ''
    state.email = ''
    state.answers = {}
  } else {
    emit('submit', input)
  }
}
</script>

<template>
  <MarketingAlert v-if="previewComplete" color="success" :title="copy('previewComplete')">
    <template #actions>
      <UButton color="neutral" size="sm" variant="outline" @click="previewComplete = false">{{
        copy('previewAgain')
      }}</UButton>
    </template>
  </MarketingAlert>
  <UForm v-else :schema="schema" :state="state" novalidate class="space-y-4" @submit="submit($event.data)">
    <UFormField name="name" :label="copy('name')" required>
      <UInput v-model="state.name" autocomplete="name" class="w-full" :disabled="busy" />
    </UFormField>
    <UFormField name="email" :label="copy('email')" required>
      <UInput v-model="state.email" type="email" autocomplete="email" class="w-full" :disabled="busy" />
    </UFormField>
    <PortalFormQuestion
      v-for="question in form.questions"
      :key="question.id"
      v-model="state.answers[question.id]"
      :locale="form.locale"
      :question="question"
    />
    <p class="text-sm text-muted">
      {{ signupConsentText(form.locale, form.topic) }}
    </p>
    <UButton type="submit" :loading="busy" class="justify-center" block>{{ copy('submit') }}</UButton>
  </UForm>
</template>
