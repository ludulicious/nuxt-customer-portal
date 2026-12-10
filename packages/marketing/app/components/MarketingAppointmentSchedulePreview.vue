<script setup lang="ts">
import { portalLanguages } from '@nuxt-customer-portal/core/shared/languages'
import { DEFAULT_TIMEZONE } from '@nuxt-customer-portal/core/shared/timezone'
import {
  appointmentSchedulePreviewSchema,
  type AppointmentSchedulePreview,
  type AppointmentSchedulePreviewInput,
  type ScheduleEmailPreview,
  type ScheduleEmailPreviewInput
} from '../../shared/appointment-schedule-preview'
import type { AppointmentWorkflowInput } from '../../shared/validation'
import type { Locale, MarketingEmailOption } from '../../shared/types'

const props = defineProps<{
  steps: AppointmentWorkflowInput['steps']
  emails: MarketingEmailOption[]
  triggerDate?: string | null
  published?: { id: string; revision: number }
  productId?: string
}>()
const open = defineModel<boolean>('open', { required: true })
const api = useMarketing()
const { t, locale } = useI18n()
const copy = (key: string) => t(`marketing.schedulePreview.${key}`)
const form = useTemplateRef('form')
const fields = reactive({
  appointment: props.triggerDate ? `${props.triggerDate}T10:00` : '',
  booking: '',
  timezone: DEFAULT_TIMEZONE as string | null,
  appointmentOccurrence: 'later' as 'earlier' | 'later',
  bookingOccurrence: 'later' as 'earlier' | 'later'
})
const state = computed(() => ({ ...fields, timings: props.steps.map((step) => step.timing) }))
const schema = useProductFormSchema(appointmentSchedulePreviewSchema, (issue) => {
  if (issue.path[0] === 'timings') {
    return copy('invalidTiming')
  }
  if (issue.path[0] === 'appointment' || issue.path[0] === 'booking') {
    return copy('invalidDateTime')
  }
  if (issue.path[0] === 'timezone') {
    return copy('invalidTimezone')
  }
})
const pending = ref(false)
const failed = ref(false)
const preview = shallowRef<{ input: AppointmentSchedulePreviewInput; result: AppointmentSchedulePreview }>()
const result = computed(() => {
  const parsed = appointmentSchedulePreviewSchema.safeParse(state.value)
  return parsed.success && JSON.stringify(parsed.data) === JSON.stringify(preview.value?.input)
    ? preview.value?.result
    : undefined
})
const previewId = useId()
const emailLanguage = ref<Locale>(locale.value === 'nl' ? 'nl' : 'en')
const selectedEmail = shallowRef<{
  index: number
  status: 'loading' | 'ready' | 'error'
  messages?: ScheduleEmailPreview
}>()
const emailMessage = computed(() => selectedEmail.value?.messages?.[emailLanguage.value])
watch(result, () => {
  selectedEmail.value = undefined
})
const choices = (field: 'appointment' | 'booking') => {
  const saved = preview.value
  return saved?.input[field] === fields[field] && saved.input.timezone === fields.timezone
    ? saved.result[`${field}Choices`]
    : []
}
const formatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: fields.timezone || DEFAULT_TIMEZONE,
      timeZoneName: 'shortOffset'
    })
)
const format = (instant: string) => formatter.value.format(new Date(instant))
const occurrenceOptions = (instants: string[]) => [
  { value: 'earlier' as const, label: format(instants[0]!) },
  { value: 'later' as const, label: format(instants.at(-1)!) }
]
function emailName(index: number) {
  const id = props.steps[index]?.action.emailId
  return props.emails.find((email) => email.id === id)?.name || t('marketing.chooseEmail')
}
function toggleEmail(index: number) {
  if (selectedEmail.value?.index === index) {
    selectedEmail.value = undefined
  } else {
    void loadEmail(index)
  }
}
async function loadEmail(index: number) {
  const appointment = result.value
  const emailId = props.steps[index]?.action.emailId
  if (!appointment || !fields.timezone || !emailId) {
    return
  }
  const source: ScheduleEmailPreviewInput['source'] = props.published
    ? { kind: 'published', workflowId: props.published.id, revision: props.published.revision, index }
    : { kind: 'draft', emailId, productId: props.productId || undefined }
  const loading = { index, status: 'loading' as const }
  selectedEmail.value = loading
  try {
    const messages = await api.previewScheduledEmail({
      appointmentAt: appointment.appointmentAt,
      timezone: fields.timezone,
      source
    })
    if (selectedEmail.value === loading) {
      selectedEmail.value = { index, status: 'ready', messages }
    }
  } catch {
    if (selectedEmail.value === loading) {
      selectedEmail.value = { index, status: 'error' }
    }
  }
}
async function calculate(input: AppointmentSchedulePreviewInput) {
  pending.value = true
  failed.value = false
  try {
    preview.value = { input, result: await api.previewAppointmentSchedule(input) }
  } catch (error) {
    const details = (error as { data?: { data?: { field?: string; code?: string } } }).data?.data
    if (details?.field && details.code) {
      form.value?.setErrors([{ name: details.field, message: copy(details.code) }])
    } else {
      failed.value = true
    }
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <UModal
    v-if="open"
    v-model:open="open"
    :title="copy('title')"
    :description="copy('description')"
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <UForm ref="form" :schema="schema" :state="state" novalidate class="space-y-4" @submit="calculate($event.data)">
        <div class="grid gap-3 sm:grid-cols-2">
          <UFormField name="appointment" :label="copy('appointment')" required>
            <UInput v-model="fields.appointment" type="datetime-local" class="w-full" />
          </UFormField>
          <UFormField name="timezone" :label="copy('timezone')" required>
            <PortalTimezoneSelect v-model="fields.timezone" :allow-inherit="false" :aria-label="copy('timezone')" />
          </UFormField>
        </div>
        <UFormField
          v-if="choices('appointment').length > 1"
          name="appointmentOccurrence"
          :label="copy('appointmentOccurrence')"
        >
          <USelect
            v-model="fields.appointmentOccurrence"
            :items="occurrenceOptions(choices('appointment'))"
            class="w-full"
          />
        </UFormField>
        <UFormField name="booking" :label="copy('booking')" :description="copy('bookingHelp')">
          <UInput v-model="fields.booking" type="datetime-local" class="w-full sm:w-auto" />
        </UFormField>
        <UFormField v-if="choices('booking').length > 1" name="bookingOccurrence" :label="copy('bookingOccurrence')">
          <USelect v-model="fields.bookingOccurrence" :items="occurrenceOptions(choices('booking'))" class="w-full" />
        </UFormField>
        <UFormField name="timings" />
        <MarketingAlert v-if="failed" color="error" :title="copy('failed')" />
        <UButton type="submit" :loading="pending" :disabled="!fields.appointment">{{ copy('calculate') }}</UButton>
      </UForm>
      <section v-if="result" class="mt-5 space-y-3 border-t border-default pt-4" aria-live="polite">
        <p class="text-sm text-muted">
          {{ t('marketing.schedulePreview.appointmentAt', { date: format(result.appointmentAt) }) }}
        </p>
        <MarketingAlert
          v-if="triggerDate && triggerDate !== fields.appointment.slice(0, 10)"
          color="warning"
          :title="copy('dateOutsideTrigger')"
        />
        <ul class="divide-y divide-default rounded-md border border-default px-3">
          <li v-for="step in result.steps" :key="step.index" class="py-1">
            <button
              type="button"
              class="flex w-full flex-wrap items-start justify-between gap-x-4 gap-y-1 rounded px-2 py-2 text-left text-sm hover:bg-elevated disabled:cursor-default disabled:hover:bg-transparent"
              :disabled="!steps[step.index]?.action.emailId"
              :aria-label="t('marketing.schedulePreview.openEmail', { name: emailName(step.index) })"
              :aria-expanded="selectedEmail?.index === step.index"
              :aria-controls="selectedEmail?.index === step.index ? previewId : undefined"
              @click="toggleEmail(step.index)"
            >
              <span class="flex items-center gap-2 font-medium">
                <UIcon
                  :name="selectedEmail?.index === step.index ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                  class="size-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
                {{ emailName(step.index) }}
              </span>
              <span class="sm:text-right">
                <time v-if="step.scheduledAt" :datetime="step.scheduledAt">{{ format(step.scheduledAt) }}</time>
                <span v-else>{{ t('marketing.whenBooked') }}</span>
                <span v-if="step.skipped" class="block text-muted">{{ copy('skipped') }}</span>
              </span>
            </button>
            <div v-if="selectedEmail?.index === step.index" :id="previewId" class="space-y-3 px-2 pb-3 pt-2">
              <USkeleton
                v-if="selectedEmail.status === 'loading'"
                class="h-24 w-full"
                :aria-label="copy('loadingEmail')"
              />
              <MarketingAlert v-else-if="selectedEmail.status === 'error'" color="error" :title="copy('failedEmail')">
                <template #actions>
                  <UButton size="sm" color="neutral" variant="outline" @click="loadEmail(step.index)">{{
                    copy('retryEmail')
                  }}</UButton>
                </template>
              </MarketingAlert>
              <template v-else-if="emailMessage">
                <UTabs
                  v-model="emailLanguage"
                  :items="portalLanguages"
                  :content="false"
                  :aria-label="copy('emailLanguage')"
                  variant="link"
                  :ui="{ list: 'justify-start', trigger: 'grow-0' }"
                />
                <p v-if="emailMessage.locale !== emailLanguage" class="text-sm text-muted">
                  {{
                    t('marketing.schedulePreview.emailFallback', {
                      language: t(`marketing.language.${emailMessage.locale}`)
                    })
                  }}
                </p>
                <template v-else>
                  <p class="break-words text-sm font-semibold">
                    {{ t('marketing.subject') }} · {{ emailMessage.subject }}
                  </p>
                  <iframe
                    :srcdoc="emailMessage.html"
                    :lang="emailMessage.locale"
                    sandbox=""
                    referrerpolicy="no-referrer"
                    class="h-96 w-full rounded-md border border-default bg-white"
                    :title="copy('emailBody')"
                  />
                </template>
              </template>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </UModal>
</template>
