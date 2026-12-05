<script setup lang="ts">
import { appointmentSamples, appointmentStarters } from '../../shared/appointment-samples'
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
const { data, error } = await useAsyncData('marketing:appointment-letter:' + props.emailId, async () =>
  props.emailId && !starter ? api.record('emails', props.emailId) : { resource: 'empty' as const }
)
const existing = starter
  ? { ...starter, name: starter.copy[language.value].subject }
  : data.value?.resource === 'emails'
    ? data.value.record
    : null
const sample = (lang: Locale, field: 'subject' | 'body') =>
  appointmentSamples[lang][Math.min(props.position, 2)]![field]
const state = reactive<MarketingEmailInput>({
  name: existing?.name ?? sample(language.value, 'subject'),
  kind: 'appointment' as const,
  copy: structuredClone(
    toRaw(
      existing?.copy ?? {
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
      existing &&
      existing.name === state.name &&
      (['nl', 'en'] as const).every(
        (l) => existing.copy[l].subject === state.copy[l].subject && existing.copy[l].body === state.copy[l].body
      )
    const email = unchanged ? existing : await api.saveEmail(state)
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
        ><div class="grid gap-5 md:grid-cols-2">
          <div class="space-y-4">
            <UFormField name="name" :label="t('marketing.name')"
              ><UInput v-model="state.name" class="w-full" /></UFormField
            ><USelect
              v-model="language"
              :aria-label="t('marketing.studio.language')"
              :items="[
                { value: 'nl', label: 'Nederlands' },
                { value: 'en', label: 'English' }
              ]"
            /><UFormField :name="'copy.' + language + '.subject'" :label="t('marketing.subject')"
              ><UInput v-model="state.copy[language].subject" class="w-full" /></UFormField
            ><UFormField name="copy" :label="t('marketing.message')"
              ><UFormField :name="'copy.' + language + '.body'"
                ><MarketingMessageEditor
                  v-model="state.copy[language].body"
                  :language="language"
                  appointment
                  :rows="9" /></UFormField></UFormField
            ><MarketingFiles
              @insert="state.copy[language].body = [state.copy[language].body, $event].filter(Boolean).join('\n\n')"
            />
            <UButton type="submit" :loading="busy">{{ t('marketing.studio.useLetter') }}</UButton>
          </div>
          <MarketingLetter :copy="state.copy[language]" :language="language" appointment /></div></UForm></template
  ></UModal>
</template>
