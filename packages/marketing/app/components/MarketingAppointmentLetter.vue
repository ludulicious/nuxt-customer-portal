<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import {
  appointmentSamples,
  appointmentStarters,
  portalAppointmentStarter,
  portalAppointmentStarterId
} from '../../shared/appointment-samples'
import { marketingEmailSchema, type MarketingEmailInput } from '../../shared/validation'
import type { Locale, MarketingEmail } from '../../shared/types'

const props = defineProps<{ emailId: string; position: number }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ use: [email: MarketingEmail] }>()
const api = useMarketing(),
  { t, locale } = useI18n()
const language = ref<Locale>(locale.value === 'nl' ? 'nl' : 'en'),
  busy = ref(false),
  failure = ref('')
const starter = appointmentStarters.find((s) => s.id === props.emailId)
const { activeOrganizationId } = usePortalSession()
const { data: existing, error } = await useAsyncData(
  'marketing:appointment-letter:' + activeOrganizationId.value + ':' + props.emailId,
  async () => {
    if (starter) {
      return { ...starter, name: starter.copy[language.value].subject }
    }
    if (!props.emailId || props.emailId === portalAppointmentStarterId) {
      const content = await api.templateContent('appointment')
      if (props.emailId || Object.keys(content).length) {
        const record = portalAppointmentStarter(content)
        return { ...record, name: record.copy[language.value].subject }
      }
      return null
    }
    const record = await api.record('emails', props.emailId)
    return record.resource === 'emails' ? record.record : null
  }
)
const sample = (lang: Locale, field: 'subject' | 'body') =>
  appointmentSamples[lang][Math.min(props.position, 2)]![field]
const state = reactive<MarketingEmailInput>({
  name: existing.value?.name ?? sample(language.value, 'subject'),
  kind: 'appointment' as const,
  copy: structuredClone(
    toRaw(
      existing.value?.copy ?? {
        nl: { subject: sample('nl', 'subject'), body: sample('nl', 'body') },
        en: { subject: sample('en', 'subject'), body: sample('en', 'body') }
      }
    )
  )
})
async function useLetter() {
  busy.value = true
  try {
    const unchanged =
      existing.value &&
      existing.value.name === state.name &&
      (['nl', 'en'] as const).every((l) => JSON.stringify(existing.value!.copy[l]) === JSON.stringify(state.copy[l]))
    const email = unchanged ? existing.value! : await api.saveEmail(state)
    emit('use', email)
    open.value = false
  } catch {
    failure.value = t('marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal v-if="open" v-model:open="open" :title="t('marketing.studio.editLetter')" :ui="{ content: 'sm:max-w-5xl' }"
    ><template #body
      ><MarketingAlert v-if="error || failure" color="error" :title="failure || t('marketing.loadFailed')" />
      <UForm v-if="!error" novalidate :schema="marketingEmailSchema" :state="state" @submit="useLetter"
        ><div class="mx-auto max-w-3xl">
          <div class="space-y-4">
            <UFormField name="name" :label="t('marketing.name')"
              ><UInput v-model="state.name" class="w-full" /></UFormField
            ><UTabs
              v-model="language"
              :items="portalLanguages"
              :aria-label="t('marketing.studio.language')"
              variant="link"
              :content="false"
              :ui="{ list: 'justify-start', trigger: 'grow-0' }"
            /><MarketingLetterStudio
              :key="language"
              v-model="state.copy[language]"
              :language="language"
              context="appointment"
              :field-prefix="'copy.' + language"
            />
            <UButton type="submit" :loading="busy">{{ t('marketing.studio.useLetter') }}</UButton>
          </div>
        </div></UForm
      ></template
    ></UModal
  >
</template>
