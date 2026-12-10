<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import type { MarketingEmailOption, MarketingEmailSettings, Purpose } from '../../shared/types'
import { purposeSchema, type PurposeInput } from '../../shared/validation'

const props = defineProps<{
  purpose: Purpose | null
  settings: MarketingEmailSettings
  invitationEmails: MarketingEmailOption[]
  busy: boolean
  fieldError?: 'name' | 'invitationEmailId'
}>()
const emit = defineEmits<{ save: [input: PurposeInput]; cancel: [] }>()
const { t, locale } = useI18n()
const state = reactive({
  name: props.purpose?.name ?? '',
  label: { en: '', nl: '', ...props.purpose?.label },
  color: props.purpose?.color ?? null,
  invitationEmailId: props.purpose?.invitationEmailId ?? null
})
const invitationEmail = computed({
  get: () => state.invitationEmailId ?? 'default',
  set: (value: string) => {
    state.invitationEmailId = value === 'default' ? null : value
  }
})
const invitationEmailItems = computed(() => [
  { value: 'default', label: t('marketing.defaultInvitationEmail') },
  ...props.invitationEmails.map(({ id, name }) => ({ value: id, label: name }))
])
const languages = computed(() =>
  [props.settings.defaultLocale, ...portalLanguages.map((language) => language.value)]
    .filter(
      (language, index, values) =>
        values.indexOf(language) === index && (props.settings.languages.includes(language) || state.label[language])
    )
    .map((language) => portalLanguages.find((item) => item.value === language)!)
)
const selectedLanguage = ref(
  languages.value.find(({ value }) => value === locale.value)?.value ?? props.settings.defaultLocale
)
const schema = useProductFormSchema(purposeSchema, (issue) => {
  if (issue.path[0] === 'label' && issue.message === 'required') {
    return t('marketing.purposeLabelRequired')
  }
  if (issue.path[0] === 'color') {
    return t('marketing.badgeColor.invalid')
  }
})
const root = useTemplateRef<HTMLElement>('root')
const form = useTemplateRef('form')

watch(
  () => props.fieldError,
  (field) => {
    if (field) {
      form.value?.setErrors([
        {
          name: field,
          message: t(field === 'name' ? 'marketing.duplicatePurpose' : 'marketing.invalidInvitationEmail')
        }
      ])
    }
  }
)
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
  <div ref="root" class="scroll-mt-20" @keydown.esc.stop="!busy && emit('cancel')">
    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <h2 class="font-semibold">{{ t(purpose ? 'marketing.editPurpose' : 'marketing.newPurpose') }}</h2>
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
        ref="form"
        :schema="schema"
        :state="state"
        novalidate
        class="space-y-4"
        @submit="emit('save', $event.data)"
      >
        <UFormField name="name" :label="t('marketing.name')" required>
          <UInput v-model="state.name" class="w-full" />
        </UFormField>
        <UTabs
          v-model="selectedLanguage"
          :items="languages"
          :content="false"
          variant="link"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        />
        <UFormField name="label" :label="t('marketing.purposeLabel')" :description="t('marketing.purposeLabelHelp')">
          <UFormField :name="`label.${selectedLanguage}`">
            <UInput v-model="state.label[selectedLanguage]" :aria-label="t('marketing.purposeLabel')" class="w-full" />
          </UFormField>
        </UFormField>
        <UFormField name="color" :label="t('marketing.badgeColor.label')" :description="t('marketing.badgeColor.help')">
          <MarketingColorPicker
            v-model="state.color"
            :preview-label="state.name.trim() || t('marketing.purpose')"
            fallback="primary"
            :disabled="busy"
          />
        </UFormField>
        <UFormField
          name="invitationEmailId"
          :label="t('marketing.invitationEmail')"
          :description="t('marketing.invitationEmailHelp')"
        >
          <USelect v-model="invitationEmail" :items="invitationEmailItems" class="w-full sm:w-96" />
          <template v-if="!invitationEmails.length" #help>
            <NuxtLink to="/admin/marketing/templates/new?kind=topic-invitation" class="text-primary underline">
              {{ t('marketing.createInvitationEmail') }}
            </NuxtLink>
          </template>
        </UFormField>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
            t('marketing.cancel')
          }}</UButton>
          <UButton
            type="submit"
            :loading="busy"
            :disabled="!state.name.trim() || !(state.label.en.trim() || state.label.nl.trim())"
            >{{ t('marketing.save') }}</UButton
          >
        </div>
      </UForm>
    </UCard>
  </div>
</template>
