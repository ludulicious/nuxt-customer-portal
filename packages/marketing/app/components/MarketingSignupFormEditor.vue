<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { MarketingEmailSettings, SignupForm } from '../../shared/types'
import { signupFormSchema, type SignupFormInput } from '../../shared/validation'

const props = defineProps<{
  form: SignupForm | null
  settings: MarketingEmailSettings
  purposes: { id: string; name: string }[]
  busy: boolean
}>()
const emit = defineEmits<{ save: [input: SignupFormInput]; cancel: [] }>()
const { t } = useI18n()
const state = reactive<SignupFormInput>({
  name: props.form?.name ?? '',
  purposeId: props.form?.purposeId ?? '',
  published: props.form?.published ?? false,
  copy: {
    en: { title: '', description: '', ...props.form?.copy.en },
    nl: { title: '', description: '', ...props.form?.copy.nl }
  }
})
const language = ref(props.settings.defaultLocale)
const languages = computed(() =>
  portalLanguages.filter((item) => props.settings.languages.includes(item.value) || !!state.copy[item.value].title)
)
const schema = useProductFormSchema(signupFormSchema, (issue) => {
  if (issue.path[0] === 'purposeId') {
    return t('marketing.choosePurposeRequired')
  }
  if (issue.message === 'signupTitleRequired') {
    return t('marketing.signup.titleRequired')
  }
})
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
    >
      <UFormField name="name" :label="t('marketing.name')" required>
        <UInput v-model="state.name" class="w-full" :disabled="busy" />
      </UFormField>
      <UFormField name="purposeId" :label="t('marketing.purpose')" required>
        <USelectMenu
          v-model="state.purposeId"
          :items="purposes"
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
      <UFormField name="published">
        <UCheckbox
          v-model="state.published"
          :label="t('marketing.signup.publish')"
          :description="t('marketing.signup.publishHelp')"
          :disabled="busy"
        />
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton
          type="submit"
          :loading="busy"
          :disabled="
            !state.name.trim() || !state.purposeId || !(state.copy.en.title.trim() || state.copy.nl.title.trim())
          "
        >
          {{ t('marketing.save') }}
        </UButton>
      </div>
    </UForm>
  </UCard>
</template>
