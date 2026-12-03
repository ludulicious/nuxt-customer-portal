<script setup lang="ts">
import { DEFAULT_TIMEZONE } from '@nuxt-customer-portal/core/shared/timezone'
import {
  appointmentSchedulePreviewSchema,
  type AppointmentSchedulePreview,
  type AppointmentSchedulePreviewInput
} from '../../shared/appointment-schedule-preview'
import type { AppointmentWorkflowInput } from '../../shared/validation'
import type { MarketingEmailOption } from '../../shared/types'

const props = defineProps<{
  steps: AppointmentWorkflowInput['steps']
  emails: MarketingEmailOption[]
  triggerDate?: string | null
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
          <li
            v-for="step in result.steps"
            :key="step.index"
            class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-sm"
          >
            <span class="font-medium">{{ emailName(step.index) }}</span>
            <div class="sm:text-right">
              <time v-if="step.scheduledAt" :datetime="step.scheduledAt">{{ format(step.scheduledAt) }}</time>
              <span v-else>{{ t('marketing.whenBooked') }}</span>
              <p v-if="step.skipped" class="text-muted">{{ copy('skipped') }}</p>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </UModal>
</template>
