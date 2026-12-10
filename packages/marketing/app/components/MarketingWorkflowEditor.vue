<script setup lang="ts">
import { appointmentStarters, portalAppointmentStarterId } from '../../shared/appointment-samples'
import { z } from 'zod'
import { useDragOrder } from '@nuxt-customer-portal/core/app/composables/useDragOrder'
import type {
  AppointmentProduct,
  CheckoutTriggerForm,
  MarketingEmailOption,
  SignupFormOption,
  Segment,
  Workflow,
  WorkflowStep
} from '../../shared/types'
import type {
  CheckoutWorkflowInput,
  SignupTrigger,
  WorkflowDraftInput,
  workflowActionSchema
} from '../../shared/validation'
import {
  appointmentWorkflowDraftSchema,
  appointmentWorkflowSchema,
  checkoutWorkflowDraftSchema,
  checkoutWorkflowSchema,
  draftWorkflowActionSchema,
  maxWorkflowActions
} from '../../shared/validation'
import {
  durationMinutes,
  workflowDuration,
  workflowDurationSchema,
  type AppointmentTiming,
  type WorkflowDuration
} from '../../shared/workflow-timing'

const props = defineProps<{
  workflow?: Workflow
  emails: MarketingEmailOption[]
  segments: Pick<Segment, 'id' | 'name'>[]
  purposes: { id: string; name: string }[]
  checkoutForms: CheckoutTriggerForm[]
  signupForms: SignupFormOption[]
  customAppointmentTemplate?: boolean
  defaultAppointmentEmailId?: string
  appointmentProducts: AppointmentProduct[] | null
  busy: boolean
}>()
const emit = defineEmits<{ save: [workflow: WorkflowDraftInput, intent: 'draft' | 'publish' | 'save']; cancel: [] }>()
const { t } = useI18n()
const previewOpen = ref(false)
const purposeOpen = ref(false)
const purposePicker = useTemplateRef('purposePicker')
const canSaveDraft = computed(() => !props.workflow || props.workflow.draft)
const publishing = ref(false)
const requireCompleteWorkflow = computed(() => !canSaveDraft.value || publishing.value)
const checkoutEditorSchema = checkoutWorkflowDraftSchema
  .omit({ steps: true })
  .extend({
    steps: z
      .array(
        z.discriminatedUnion('type', [
          z.object({ type: z.literal('wait'), duration: workflowDurationSchema }),
          z.object({ type: z.literal('action'), action: draftWorkflowActionSchema })
        ])
      )
      .max(maxWorkflowActions * 2 + 1)
  })
  .transform(({ steps, ...workflow }): CheckoutWorkflowInput => ({
    ...workflow,
    steps: steps.map((step) =>
      step.type === 'wait'
        ? { waitMinutes: durationMinutes(step.duration), action: { type: 'wait' as const } }
        : { waitMinutes: 0, action: step.action }
    )
  }))
const checkoutPublishSchema = checkoutEditorSchema.pipe(checkoutWorkflowSchema)
type DraftAction = {
  key: string
  type: 'action'
  timing: AppointmentTiming
  action: z.infer<typeof workflowActionSchema>
}
type DraftWait = { key: string; type: 'wait'; duration: WorkflowDuration }
type DraftBlock = DraftAction | DraftWait
let nextKey = 0
function beforeStart(): AppointmentTiming {
  return { reference: 'before-start', duration: { days: 1, hours: 0, minutes: 0 } }
}
function makeAction(step?: WorkflowStep): DraftAction {
  return {
    key: String(nextKey++),
    type: 'action',
    timing: step && 'timing' in step ? structuredClone(toRaw(step.timing)) : { reference: 'booking' },
    action: step?.action && step.action.type !== 'wait' ? { ...step.action } : { type: 'email', emailId: '' }
  }
}
function makeWait(minutes = 0): DraftWait {
  return { key: String(nextKey++), type: 'wait', duration: workflowDuration(minutes) }
}
function editBlocks(step: WorkflowStep): DraftBlock[] {
  if ('waitMinutes' in step && step.action?.type === 'wait') {
    return [makeWait(step.waitMinutes)]
  }
  const action = makeAction(step)
  return 'waitMinutes' in step && step.waitMinutes ? [makeWait(step.waitMinutes), action] : [action]
}
const route = useRoute()
const linkedForm = props.signupForms.find((f) => f.id === route.query.signup && f.purposeId === route.query.topic)
const preset = route.query.start === 'appointment' && props.appointmentProducts !== null
const kind = ref<'appointment' | 'checkout'>(props.workflow?.kind ?? (preset ? 'appointment' : 'checkout'))
const localEmails = ref<MarketingEmailOption[]>([])
const allEmails = computed(() => [
  ...props.emails,
  ...localEmails.value.filter((e) => !props.emails.some((p) => p.id === e.id))
])
const selectedStep = shallowRef<DraftAction>()
const selectedPosition = ref(0),
  letterOpen = ref(false),
  expanded = ref('')
function editLetter(step: DraftAction, index: number) {
  selectedStep.value = step
  selectedPosition.value = index
  letterOpen.value = true
}
function useLetter(email: MarketingEmailOption) {
  if (selectedStep.value) {
    selectedStep.value.action = { type: 'email', emailId: email.id }
    localEmails.value = [...localEmails.value.filter((item) => item.id !== email.id), email]
  }
}
function presetSteps() {
  const requested = typeof route.query.template === 'string' ? route.query.template : ''
  const matchedRequested =
    requested && requested !== 'appointment'
      ? props.emails.find((email) => email.kind === 'appointment' && email.id === requested)?.id
      : undefined
  const firstEmailId =
    matchedRequested ??
    props.defaultAppointmentEmailId ??
    (props.customAppointmentTemplate || requested === 'appointment'
      ? portalAppointmentStarterId
      : appointmentStarters[0]!.id)
  return [7, 3, 1].map((days, index) => ({
    ...makeAction(),
    action: {
      type: 'email' as const,
      emailId: index === 0 ? firstEmailId : appointmentStarters[index]!.id
    },
    timing: { reference: 'before-start' as const, duration: { days, hours: 0, minutes: 0 } }
  }))
}
const drafts = reactive<Record<'checkout' | 'appointment', DraftBlock[]>>({
  checkout: props.workflow?.kind === 'checkout' ? props.workflow.steps.flatMap(editBlocks) : [makeAction()],
  appointment: props.workflow?.kind === 'appointment' ? props.workflow.steps.map(makeAction) : presetSteps()
})
const blocks = computed({
  get: () => drafts[kind.value],
  set: (steps) => {
    drafts[kind.value] = steps
  }
})
const state = reactive({
  kind,
  name: props.workflow?.name ?? (preset ? t('marketing.studio.appointmentSeries') : ''),
  purposeId: props.workflow?.kind === 'checkout' ? (props.workflow.purposeId ?? '') : (linkedForm?.purposeId ?? ''),
  triggers: props.workflow?.kind === 'checkout' ? props.workflow.triggers.map((trigger) => ({ ...trigger })) : [],
  signupTriggers:
    props.workflow?.kind === 'checkout'
      ? (
          props.workflow.signupTriggers ??
          (props.workflow.signupFormIds ?? []).map((formId): SignupTrigger => ({ formId, condition: null }))
        ).map((trigger) => ({ formId: trigger.formId, condition: trigger.condition ? { ...trigger.condition } : null }))
      : linkedForm
        ? [{ formId: linkedForm.id, condition: null }]
        : [],
  appointmentTrigger:
    props.workflow?.kind === 'appointment'
      ? { ...props.workflow.appointmentTrigger }
      : { productId: '', date: null as string | null },
  steps: blocks
})
const appointment = computed(() => state.kind === 'appointment')
const workflowForm = useTemplateRef('workflowForm')
const sequence = useTemplateRef<HTMLElement>('sequence')
const stepIds = computed(() => state.steps.map(({ key }) => key))
const stepsById = computed(() => new Map(state.steps.map((step, index) => [step.key, { step, index }])))
const sortingDisabled = computed(() => appointment.value || props.busy || state.steps.length < 2)
function canOrder(ids: string[]) {
  return !ids.some(
    (id, index) =>
      stepsById.value.get(id)?.step.type === 'wait' && stepsById.value.get(ids[index - 1] ?? '')?.step.type === 'wait'
  )
}
const { draggedId, orderedIds, start, over, finish, cancel } = useDragOrder({
  ids: stepIds,
  disabled: sortingDisabled,
  container: sequence,
  selector: '[data-workflow-step]',
  canOrder
})
const displayedSteps = computed(() => orderedIds.value.map((id) => stepsById.value.get(id)!))
const reorderHelpId = useId()
const orderAnnouncement = ref('')
const schema = useProductFormSchema(
  computed(() =>
    requireCompleteWorkflow.value
      ? appointment.value
        ? appointmentWorkflowSchema
        : checkoutPublishSchema
      : appointment.value
        ? appointmentWorkflowDraftSchema
        : checkoutEditorSchema
  ),
  (issue) => {
    if (
      [
        'duplicateTrigger',
        'duplicateSignupTrigger',
        'durationTooLong',
        'beforeStartRequired',
        'workflowActionRequired',
        'tooManyWorkflowActions',
        'adjacentWorkflowWaits'
      ].includes(issue.message)
    ) {
      return t(`marketing.${issue.message}`)
    }
    if (issue.path.at(-1) === 'purposeId') {
      return t('marketing.choosePurposeRequired')
    }
    if (issue.path.at(-1) === 'productId') {
      return t('marketing.chooseAppointmentProduct')
    }
    if (issue.path.at(-1) === 'segmentId') {
      return t('marketing.chooseSegment')
    }
    if (issue.path.at(-1) === 'emailId') {
      return t('marketing.chooseEmailRequired')
    }
  }
)
const relevantProducts = computed(() =>
  (props.appointmentProducts ?? [])
    .filter((product) => product.active || product.id === state.appointmentTrigger.productId)
    .map((product) => ({ value: product.id, label: product.name }))
)
const compatibleForms = computed(() =>
  props.checkoutForms
    .map((form) => ({
      ...form,
      questions: form.questions.filter(
        (question) =>
          question.purposeId === state.purposeId ||
          state.triggers.some((trigger) => trigger.formId === form.id && trigger.questionId === question.id)
      )
    }))
    .filter((form) => form.questions.length)
)
const options = computed(() =>
  allEmails.value
    .filter((email) => email.kind === (appointment.value ? 'appointment' : 'marketing'))
    .map((email) => ({ value: email.id, label: email.name }))
)
const actions = computed(() => state.steps.filter((step) => step.type === 'action'))
const appointmentPreviewSteps = computed(() =>
  actions.value.map(({ timing, action }) => ({
    timing,
    action: { type: 'email' as const, emailId: action.type === 'email' ? action.emailId : '' }
  }))
)
const segmentOptions = computed(() => props.segments.map(({ id, name }) => ({ value: id, label: name })))
const actionOptions = computed(() => [
  { value: 'email' as const, label: t('marketing.emailAction') },
  { value: 'add-to-segment' as const, label: t('marketing.segmentAction') }
])
const blockName = (step: DraftBlock) =>
  t(
    step.type === 'wait'
      ? 'marketing.waitDuration'
      : step.action.type === 'email'
        ? 'marketing.emailAction'
        : 'marketing.segmentAction'
  )
function reorderSteps(ids: string[], movedId: string) {
  const position = ids.indexOf(movedId)
  if (position === stepIds.value.indexOf(movedId)) {
    return
  }
  state.steps = ids.map((id) => stepsById.value.get(id)!.step)
  workflowForm.value?.clear(/^steps\./)
  orderAnnouncement.value = t('marketing.blockMoved', { position: position + 1, count: ids.length })
}
function dropStep(event: DragEvent) {
  over(event)
  const result = finish()
  if (result) {
    event.preventDefault()
    event.stopPropagation()
    reorderSteps(result.ids, result.id)
  }
}
function moveStep(index: number, delta: number, event: KeyboardEvent) {
  if (sortingDisabled.value || draggedId.value) {
    return
  }
  const ids = [...stepIds.value]
  const [id] = ids.splice(index, 1)
  for (let target = index + delta; target >= 0 && target <= ids.length; target += delta) {
    const candidate = [...ids]
    candidate.splice(target, 0, id!)
    if (canOrder(candidate)) {
      reorderSteps(candidate, id!)
      const handle = event.currentTarget as HTMLElement
      void nextTick(() => handle.focus({ preventScroll: true }))
      return
    }
  }
}
function canAddWait(index: number) {
  return state.steps[index - 1]?.type !== 'wait' && state.steps[index]?.type !== 'wait'
}
function addWait(index: number) {
  if (canAddWait(index)) {
    state.steps.splice(index, 0, makeWait())
    workflowForm.value?.clear(/^steps\./)
  }
}
function betweenWaits(index: number) {
  return state.steps[index - 1]?.type === 'wait' && state.steps[index + 1]?.type === 'wait'
}
function removeStep(index: number) {
  state.steps.splice(index, 1)
  workflowForm.value?.clear(/^steps\./)
}
function chooseConsentPurpose() {
  purposePicker.value?.triggerRef?.focus()
  purposeOpen.value = true
}
function chooseSaveIntent(event: SubmitEvent) {
  publishing.value = canSaveDraft.value && event.submitter?.getAttribute('value') === 'publish'
}
function submit(workflow: WorkflowDraftInput) {
  emit('save', workflow, publishing.value ? 'publish' : canSaveDraft.value ? 'draft' : 'save')
}
</script>

<template>
  <UCard class="scroll-mt-20" @keydown.esc.stop="!busy && emit('cancel')">
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-semibold">{{ t(workflow ? 'marketing.editWorkflow' : 'marketing.newWorkflow') }}</h2>
        <div class="flex items-center gap-2">
          <UButton
            v-if="appointment"
            type="button"
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-lucide-calendar-clock"
            @click="previewOpen = true"
            >{{ t('marketing.schedulePreview.title') }}</UButton
          >
          <UButton
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="t('marketing.cancel')"
            :disabled="busy"
            @click="emit('cancel')"
          />
        </div>
      </div>
    </template>
    <UForm
      ref="workflowForm"
      :schema="schema"
      :state="state"
      :validate-on="['input']"
      novalidate
      class="space-y-5"
      @submit.capture="chooseSaveIntent"
      @submit="submit($event.data)"
    >
      <UFormField name="name" :label="t('marketing.name')" required>
        <UInput v-model="state.name" class="w-full" />
      </UFormField>
      <UFormField name="kind" :label="t('marketing.workflowTriggerType')" required>
        <USelect
          v-model="state.kind"
          :disabled="!canSaveDraft"
          :items="[
            { value: 'checkout', label: t('marketing.consentWorkflow') },
            { value: 'appointment', label: t('marketing.appointmentWorkflow'), disabled: appointmentProducts === null }
          ]"
          class="w-full sm:w-72"
        />
      </UFormField>
      <UFormField
        v-if="!appointment"
        name="purposeId"
        :label="t('marketing.purpose')"
        :description="t('marketing.workflowPurposeHelp')"
        :required="requireCompleteWorkflow"
      >
        <USelectMenu
          ref="purposePicker"
          v-model:open="purposeOpen"
          v-model="state.purposeId"
          :items="purposes.map((purpose) => ({ value: purpose.id, label: purpose.name }))"
          value-key="value"
          :placeholder="t('marketing.choosePurpose')"
          :aria-label="t('marketing.purpose')"
          class="w-full"
        />
      </UFormField>
      <MarketingAlert v-if="!appointment && !purposes.length" color="warning" :title="t('marketing.purposeRequired')">
        <template #actions>
          <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/purposes">{{
            t('marketing.purposes')
          }}</UButton>
        </template>
      </MarketingAlert>
      <aside v-if="appointment" class="rounded-xl border border-success/20 bg-success/5 p-4">
        <strong>{{ t('marketing.whenBooked') }}</strong>
        <p class="mt-1 text-sm text-muted">{{ t('marketing.studio.bookingConfirmation') }}</p>
      </aside>
      <UFormField name="steps" :label="t('marketing.workflowSequence')">
        <p :id="reorderHelpId" class="sr-only">{{ t('marketing.reorderHelp') }}</p>
        <p class="sr-only" role="status">{{ orderAnnouncement }}</p>
        <div ref="sequence" class="relative mx-auto mt-2 max-w-3xl" @dragenter="over" @dragover="over" @drop="dropStep">
          <TransitionGroup tag="ol" move-class="products-sort-move">
            <li key="trigger">
              <div v-if="appointment" class="space-y-3 rounded-lg bg-primary/5 p-4 ring-1 ring-inset ring-primary/25">
                <div class="flex items-start gap-3">
                  <UIcon
                    name="i-lucide-calendar-check"
                    class="mt-0.5 size-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 class="font-semibold">{{ t('marketing.appointmentWorkflow') }}</h3>
                    <p class="text-sm text-muted">{{ t('marketing.appointmentWorkflowHelp') }}</p>
                  </div>
                </div>
                <UFormField
                  name="appointmentTrigger.productId"
                  :label="t('marketing.appointmentProduct')"
                  :required="requireCompleteWorkflow"
                >
                  <USelectMenu
                    v-model="state.appointmentTrigger.productId"
                    :items="relevantProducts"
                    value-key="value"
                    :placeholder="t('marketing.chooseAppointmentProduct')"
                    :aria-label="t('marketing.appointmentProduct')"
                    class="w-full"
                  />
                </UFormField>
                <UFormField
                  name="appointmentTrigger.date"
                  :label="t('marketing.appointmentDateFilter')"
                  :description="t('marketing.appointmentDateHelp')"
                >
                  <UInput
                    :model-value="state.appointmentTrigger.date ?? ''"
                    type="date"
                    class="w-full"
                    @update:model-value="state.appointmentTrigger.date = $event ? String($event) : null"
                  />
                </UFormField>
              </div>
              <MarketingWorkflowTriggers
                v-else
                v-model="state.triggers"
                v-model:signup-triggers="state.signupTriggers"
                :forms="compatibleForms"
                :signup-forms="signupForms"
                :purpose-id="state.purposeId"
                :has-purposes="!!purposes.length"
                :busy="busy"
                @choose-purpose="chooseConsentPurpose"
              />
            </li>
            <li
              v-for="({ step, index }, position) in displayedSteps"
              :key="step.key"
              :data-workflow-step="step.key"
              :draggable="!sortingDisabled"
              :class="{ 'products-sort-slot rounded-lg': draggedId === step.key }"
              @dragstart.self="start($event, step.key)"
              @dragend="cancel"
            >
              <div class="flex justify-center py-2" aria-hidden="true">
                <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
              </div>
              <div
                class="space-y-3 rounded-lg border border-default p-4"
                :class="step.type === 'wait' ? 'bg-muted' : 'bg-default'"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <button
                      v-if="!appointment && state.steps.length > 1"
                      type="button"
                      :disabled="sortingDisabled"
                      class="grid size-9 shrink-0 cursor-grab place-items-center rounded text-muted hover:text-default focus-visible:outline-2 focus-visible:outline-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
                      :aria-label="t('marketing.reorderBlock', { block: blockName(step), position: position + 1 })"
                      :aria-describedby="reorderHelpId"
                      :title="t('marketing.reorderBlock', { block: blockName(step), position: position + 1 })"
                      aria-keyshortcuts="ArrowUp ArrowDown"
                      @keydown.esc.stop.prevent="cancel"
                      @keydown.up.prevent="moveStep(index, -1, $event)"
                      @keydown.down.prevent="moveStep(index, 1, $event)"
                    >
                      <UIcon name="i-lucide-grip-vertical" class="size-5" aria-hidden="true" />
                    </button>
                    <UIcon
                      :name="
                        step.type === 'wait'
                          ? 'i-lucide-clock-3'
                          : step.action.type === 'email'
                            ? 'i-lucide-mail'
                            : 'i-lucide-tags'
                      "
                      class="size-5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <div v-if="appointment && step.type === 'action'">
                      <p class="text-xs font-medium text-primary">
                        {{
                          step.timing.reference === 'booking'
                            ? t('marketing.whenBooked')
                            : step.timing.duration.hours || step.timing.duration.minutes
                              ? t('marketing.studio.before', {
                                  days: step.timing.duration.days,
                                  hours: step.timing.duration.hours,
                                  minutes: step.timing.duration.minutes
                                })
                              : t(
                                  step.timing.duration.days === 1
                                    ? 'marketing.studio.dayBefore'
                                    : 'marketing.studio.daysBefore',
                                  { n: step.timing.duration.days }
                                )
                        }}
                      </p>
                      <button
                        v-if="step.action.type === 'email'"
                        type="button"
                        class="text-left font-semibold"
                        @click="editLetter(step, index)"
                      >
                        {{
                          options.find((e) => e.value === (step.action.type === 'email' ? step.action.emailId : ''))
                            ?.label || t(`marketing.studio.nurture.${Math.min(index, 2)}.subject`)
                        }}
                      </button>
                    </div>
                    <p v-else class="font-semibold">{{ blockName(step) }}</p>
                  </div>
                  <UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-x"
                    :aria-label="t(step.type === 'wait' ? 'marketing.removeWait' : 'marketing.remove')"
                    :disabled="busy || (step.type === 'action' && (actions.length === 1 || betweenWaits(index)))"
                    :title="betweenWaits(index) ? t('marketing.cannotRemoveBetweenWaits') : undefined"
                    @click="removeStep(index)"
                  />
                </div>
                <div v-if="appointment && step.type === 'action'" class="flex flex-wrap gap-2">
                  <UButton type="button" variant="soft" icon="i-lucide-pencil" @click="editLetter(step, index)">{{
                    t('marketing.studio.editLetter')
                  }}</UButton
                  ><UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-clock"
                    :aria-expanded="expanded === step.key"
                    @click="expanded = expanded === step.key ? '' : step.key"
                    >{{ t('marketing.studio.timing') }}</UButton
                  >
                </div>
                <div v-show="!appointment || expanded === step.key">
                  <MarketingWorkflowDuration
                    v-if="step.type === 'wait'"
                    v-model="step.duration"
                    :field="`steps.${index}.duration`"
                  />
                  <template v-else>
                    <UFormField
                      v-if="!appointment"
                      :name="`steps.${index}.action.type`"
                      :label="t('marketing.actionType')"
                    >
                      <USelect
                        :model-value="step.action.type"
                        :items="actionOptions"
                        :disabled="busy"
                        class="w-full sm:w-52"
                        @update:model-value="
                          step.action =
                            $event === 'email'
                              ? { type: 'email', emailId: '' }
                              : { type: 'add-to-segment', segmentId: '' }
                        "
                      />
                    </UFormField>
                    <UFormField
                      v-if="step.action.type === 'email'"
                      :name="'steps.' + index + '.action.emailId'"
                      :label="t('marketing.emailDefinition')"
                      :required="requireCompleteWorkflow"
                    >
                      <div
                        v-if="!appointment"
                        class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default px-3.5 py-2.5"
                      >
                        <button
                          type="button"
                          class="min-w-0 flex-1 truncate text-left text-sm font-medium"
                          :class="step.action.emailId ? 'text-highlighted hover:text-primary' : 'text-muted'"
                          @click="editLetter(step, index)"
                        >
                          {{
                            options.find((e) => e.value === (step.action.type === 'email' ? step.action.emailId : ''))
                              ?.label || t('marketing.studio.noEmailYet')
                          }}
                        </button>
                        <UButton
                          type="button"
                          size="sm"
                          variant="soft"
                          icon="i-lucide-pencil"
                          :disabled="busy"
                          @click="editLetter(step, index)"
                          >{{
                            t(step.action.emailId ? 'marketing.studio.editLetter' : 'marketing.studio.writeEmail')
                          }}</UButton
                        >
                      </div>
                      <USelectMenu
                        v-else
                        v-model="step.action.emailId"
                        :items="options"
                        value-key="value"
                        :placeholder="t('marketing.chooseEmail')"
                        :aria-label="t('marketing.emailDefinition')"
                        :disabled="!options.length"
                        class="w-full"
                      />
                    </UFormField>
                    <UFormField
                      v-else
                      :name="`steps.${index}.action.segmentId`"
                      :label="t('marketing.segment')"
                      :required="requireCompleteWorkflow"
                    >
                      <USelectMenu
                        v-model="step.action.segmentId"
                        :items="segmentOptions"
                        value-key="value"
                        :placeholder="t('marketing.chooseSegment')"
                        :aria-label="t('marketing.segment')"
                        class="w-full"
                      />
                    </UFormField>
                    <template v-if="appointment">
                      <UFormField
                        :name="`steps.${index}.timing.reference`"
                        :label="t('marketing.appointmentStepTiming')"
                      >
                        <USelect
                          :model-value="step.timing.reference"
                          :items="[
                            { value: 'booking', label: t('marketing.whenBooked') },
                            { value: 'before-start', label: t('marketing.beforeAppointment') }
                          ]"
                          :disabled="busy"
                          class="w-full sm:w-52"
                          @update:model-value="
                            step.timing = $event === 'booking' ? { reference: 'booking' } : beforeStart()
                          "
                        />
                      </UFormField>
                      <MarketingWorkflowDuration
                        v-if="step.timing.reference === 'before-start'"
                        v-model="step.timing.duration"
                        :field="`steps.${index}.timing.duration`"
                      />
                    </template>
                    <UButton
                      v-else-if="canAddWait(index)"
                      type="button"
                      icon="i-lucide-clock-3"
                      color="neutral"
                      variant="ghost"
                      size="sm"
                      :disabled="busy"
                      @click="addWait(index)"
                    >
                      {{ t('marketing.addWait') }}
                    </UButton>
                  </template>
                </div>
              </div>
            </li>
            <li v-if="appointment" key="appointment-start">
              <div class="flex justify-center py-2" aria-hidden="true">
                <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
              </div>
              <div class="flex items-center gap-3 rounded-lg border border-default bg-muted p-4 font-medium">
                <UIcon name="i-lucide-calendar-clock" class="size-5 text-primary" aria-hidden="true" />
                {{ t('marketing.appointmentStarts') }}
              </div>
            </li>
          </TransitionGroup>
        </div>
        <div class="mx-auto mt-4 flex max-w-xl flex-wrap gap-2">
          <UButton
            type="button"
            icon="i-lucide-plus"
            color="neutral"
            variant="outline"
            :disabled="busy || actions.length >= maxWorkflowActions"
            @click="state.steps.push(makeAction())"
          >
            {{ t(appointment ? 'marketing.addStep' : 'marketing.addAction') }}
          </UButton>
          <UButton
            v-if="!appointment && canAddWait(state.steps.length)"
            type="button"
            icon="i-lucide-clock-3"
            color="neutral"
            variant="outline"
            :disabled="busy"
            @click="addWait(state.steps.length)"
          >
            {{ t('marketing.addWait') }}
          </UButton>
        </div>
      </UFormField>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <p v-if="canSaveDraft" class="mr-auto text-sm text-muted">{{ t('marketing.workflowDraftHelp') }}</p>
        <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton
          type="submit"
          :variant="canSaveDraft ? 'outline' : 'solid'"
          :color="canSaveDraft ? 'neutral' : 'primary'"
          :disabled="busy"
          :loading="busy && !publishing"
        >
          {{ t(canSaveDraft ? 'marketing.saveDraft' : 'marketing.save') }}
        </UButton>
        <UButton v-if="canSaveDraft" type="submit" value="publish" :disabled="busy" :loading="busy && publishing">
          {{ t('marketing.saveAndPublish') }}
        </UButton>
      </div>
    </UForm>
  </UCard>
  <MarketingAppointmentSchedulePreview
    v-if="previewOpen"
    v-model:open="previewOpen"
    :steps="appointmentPreviewSteps"
    :emails="allEmails"
    :trigger-date="state.appointmentTrigger.date"
    :product-id="state.appointmentTrigger.productId"
  />
  <MarketingAppointmentLetter
    v-if="letterOpen && selectedStep?.action.type === 'email'"
    v-model:open="letterOpen"
    :email-id="selectedStep.action.emailId"
    :position="selectedPosition"
    :kind="appointment ? 'appointment' : 'marketing'"
    @use="useLetter"
  />
</template>
