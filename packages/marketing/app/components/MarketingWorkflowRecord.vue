<script setup lang="ts">
import { appointmentStarters, portalAppointmentStarter } from '../../shared/appointment-samples'
import { workflowStatusBadgeColor } from '../../shared/badge-colors'
import type { Workflow, WorkflowStep } from '../../shared/types'
import type { WorkflowDraftInput } from '../../shared/validation'
import { workflowDuration } from '../../shared/workflow-timing'

const props = defineProps<{ workflow: Workflow | null; editing: boolean; refresh: () => Promise<void> }>()
const emit = defineEmits<{ saved: [id: string]; cancel: [] }>()
const { t, locale } = useI18n()
const api = useMarketing()
const [emailData, triggerData, optionsData, signupData, productData, templateData, appointmentTemplates] =
  await Promise.all([
    useAsyncData('marketing:email-options', api.emailOptions),
    useAsyncData('marketing:checkout-trigger-forms', api.checkoutTriggerForms),
    useAsyncData('marketing:options', api.options),
    useAsyncData('marketing:signup-form-options', api.signupFormOptions),
    useAsyncData('marketing:appointment-products', api.appointmentProducts),
    useAsyncData('marketing:appointment-template:' + usePortalSession().activeOrganizationId.value, () =>
      api.templateContent('appointment')
    ),
    useAsyncData('marketing:appointment-templates:' + usePortalSession().activeOrganizationId.value, () =>
      api.templates('appointment')
    )
  ])
const defaultAppointmentEmailId = computed(() => {
  const saved = (appointmentTemplates.data.value ?? []).find(
    (item) => item.defaultFor === 'appointment' && !item.builtInStarter
  )
  return saved?.id
})
const emails = computed(() => [
  ...(emailData.data.value ?? []),
  ...[...appointmentStarters, portalAppointmentStarter(templateData.data.value ?? {})].map(({ id, kind, copy }) => ({
    id,
    kind,
    name: copy[locale.value === 'nl' ? 'nl' : 'en'].subject
  }))
])
const checkoutForms = triggerData.data
const options = optionsData.data
const signupForms = signupData.data
const appointmentProducts = productData.data
const loadError = computed(() =>
  [emailData, triggerData, optionsData, signupData, productData, templateData].some(({ error }) => error.value)
)
const previewOpen = ref(false)
const appointment = computed(() => (props.workflow?.kind === 'appointment' ? props.workflow : undefined))
const busy = ref(false)
const failure = ref('')
const errorKeys: Record<string, string> = {
  INVALID_CHECKOUT_TRIGGER: 'marketing.invalidCheckoutTrigger',
  INVALID_SIGNUP_TRIGGER: 'marketing.signup.invalidTrigger',
  INVALID_APPOINTMENT_PRODUCT: 'marketing.chooseAppointmentProduct',
  INVALID_WORKFLOW_SEGMENT: 'marketing.chooseSegment'
}

const triggerName = computed(() => {
  const workflow = props.workflow
  return workflow?.kind === 'appointment'
    ? appointmentProducts.value?.products?.find(({ id }) => id === workflow.appointmentTrigger.productId)?.name
    : options.value?.purposes.find(({ id }) => id === workflow?.purposeId)?.name
})

function durationText(duration: ReturnType<typeof workflowDuration>) {
  const entries = [
    [duration.days, 'day'],
    [duration.hours, 'hour'],
    [duration.minutes, 'minute']
  ] as const
  return (duration.days || duration.hours || duration.minutes ? entries.filter(([value]) => value) : entries.slice(-1))
    .map(([value, unit]) =>
      new Intl.NumberFormat(locale.value, { style: 'unit', unit, unitDisplay: 'long' }).format(value)
    )
    .join(' · ')
}
function stepName(step: WorkflowStep) {
  const { action } = step
  switch (action?.type) {
    case 'wait':
      return t('marketing.waitDuration')
    case 'email':
      return emails.value?.find(({ id }) => id === action.emailId)?.name ?? t('marketing.emailAction')
    case 'add-to-segment':
      return options.value?.segments.find(({ id }) => id === action.segmentId)?.name ?? t('marketing.segmentAction')
    default:
      return t('marketing.emailAction')
  }
}
function stepTiming(step: WorkflowStep) {
  if ('timing' in step) {
    return step.timing.reference === 'booking'
      ? t('marketing.whenBooked')
      : [t('marketing.beforeAppointment'), durationText(step.timing.duration)].join(' · ')
  }
  return step.waitMinutes || step.action?.type === 'wait' ? durationText(workflowDuration(step.waitMinutes)) : undefined
}

async function change(input?: WorkflowDraftInput, intent: 'draft' | 'publish' | 'save' = 'save') {
  busy.value = true
  failure.value = ''
  try {
    if (input) {
      const result = await api.saveWorkflow(input, intent, props.workflow?.id)
      emit('saved', result.id)
    } else if (props.workflow) {
      await api.pauseWorkflow(props.workflow.id, !props.workflow.paused)
      await props.refresh()
    }
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = t((code && errorKeys[code]) || 'marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
async function moveSection() {
  const workflow = props.workflow
  if (!workflow || busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  try {
    await api.setWorkflowDownloadSection(workflow.id, !workflow.inDownloadSection)
    clearNuxtData('marketing:sequences')
    await props.refresh()
  } catch {
    failure.value = t('marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <MarketingAlert v-if="loadError || failure" color="error" :title="failure || t('marketing.loadFailed')" />
    <MarketingWorkflowEditor
      v-if="editing && !loadError"
      :workflow="workflow ?? undefined"
      :emails="emails ?? []"
      :purposes="options?.purposes ?? []"
      :segments="options?.segments ?? []"
      :checkout-forms="checkoutForms ?? []"
      :signup-forms="signupForms ?? []"
      :appointment-products="appointmentProducts?.products ?? null"
      :busy="busy"
      :custom-appointment-template="!!Object.keys(templateData.data.value ?? {}).length"
      :default-appointment-email-id="defaultAppointmentEmailId"
      @save="change"
      @cancel="emit('cancel')"
    />
    <UCard v-else-if="workflow">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="font-medium">
            {{ t(workflow.kind === 'appointment' ? 'marketing.appointmentWorkflow' : 'marketing.consentWorkflow') }}
          </p>
          <p v-if="triggerName" class="text-sm text-muted">{{ triggerName }}</p>
          <p v-if="!workflow.draft" class="text-sm text-muted">
            {{
              t(
                'marketing.workflowDetails',
                { revision: workflow.revision, enrolled: workflow.enrolled },
                workflow.enrolled
              )
            }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <UBadge
            :color="
              workflowStatusBadgeColor(
                workflow.archived ? 'archived' : workflow.draft ? 'draft' : workflow.paused ? 'paused' : 'published'
              )
            "
            :variant="workflow.archived ? 'outline' : 'subtle'"
            >{{
              t(
                workflow.archived
                  ? 'marketing.workflowLifecycle.archived'
                  : workflow.draft
                    ? 'marketing.workflowDraft'
                    : workflow.paused
                      ? 'marketing.paused'
                      : 'marketing.workflowPublished'
              )
            }}</UBadge
          >
          <UButton
            v-if="workflow.kind === 'checkout' && !workflow.archived"
            color="neutral"
            variant="outline"
            icon="i-lucide-folder-input"
            :disabled="busy"
            @click="moveSection"
          >
            {{
              t(
                workflow.inDownloadSection ? 'marketing.studio.moveToSubscriptions' : 'marketing.studio.moveToDownloads'
              )
            }}
          </UButton>
          <UButton
            v-if="appointment"
            color="neutral"
            variant="outline"
            icon="i-lucide-calendar-clock"
            @click="previewOpen = true"
          >
            {{ t('marketing.schedulePreview.title') }}
          </UButton>
          <UButton
            v-if="!workflow.draft && !workflow.archived"
            color="neutral"
            variant="outline"
            :loading="busy"
            @click="change()"
          >
            {{ t(workflow.paused ? 'marketing.resume' : 'marketing.pause') }}
          </UButton>
        </div>
      </div>
      <h2 class="mt-6 font-serif text-2xl font-semibold">{{ t('marketing.workflowSequence') }}</h2>
      <ol class="mt-3 list-decimal space-y-3 border-l border-primary/30 pl-7">
        <li v-for="(step, index) in workflow.steps" :key="index" class="rounded-lg border border-default p-3">
          <p>{{ stepName(step) }}</p>
          <p v-if="stepTiming(step)" class="text-sm text-muted">{{ stepTiming(step) }}</p>
        </li>
      </ol>
    </UCard>
    <MarketingBookingProgress v-if="!editing && appointment" :workflow-id="appointment.id" />
  </div>
  <MarketingAppointmentSchedulePreview
    v-if="previewOpen && appointment"
    v-model:open="previewOpen"
    :steps="appointment.steps"
    :emails="emails ?? []"
    :trigger-date="appointment.appointmentTrigger.date"
    :product-id="appointment.appointmentTrigger.productId"
    :published="appointment.draft ? undefined : { id: appointment.id, revision: appointment.revision }"
  />
</template>
