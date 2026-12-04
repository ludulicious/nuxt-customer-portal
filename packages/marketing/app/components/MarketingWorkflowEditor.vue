<script setup lang="ts">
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
import {
  appointmentWorkflowSchema,
  checkoutWorkflowSchema,
  type SignupTrigger,
  workflowActionSchema,
  type WorkflowInput
} from '../../shared/validation'
import {
  durationMinutes,
  workflowDuration,
  workflowDurationSchema,
  type AppointmentTiming
} from '../../shared/workflow-timing'

const props = defineProps<{
  workflow?: Workflow
  emails: MarketingEmailOption[]
  segments: Pick<Segment, 'id' | 'name'>[]
  purposes: { id: string; name: string }[]
  checkoutForms: CheckoutTriggerForm[]
  signupForms: SignupFormOption[]
  appointmentProducts: AppointmentProduct[] | null
  busy: boolean
}>()
const emit = defineEmits<{ publish: [workflow: WorkflowInput]; cancel: [] }>()
const { t } = useI18n()
const previewOpen = ref(false)
const checkoutEditorSchema = checkoutWorkflowSchema
  .omit({ steps: true })
  .extend({
    steps: z
      .array(z.object({ duration: workflowDurationSchema.nullable(), action: workflowActionSchema }))
      .min(1)
      .max(20)
  })
  .transform(({ steps, ...workflow }) => ({
    ...workflow,
    steps: steps.map(({ duration, action }) => ({ waitMinutes: duration ? durationMinutes(duration) : 0, action }))
  }))
let nextKey = 0
function beforeStart(): AppointmentTiming {
  return { reference: 'before-start', duration: { days: 1, hours: 0, minutes: 0 } }
}
function makeStep(step?: WorkflowStep) {
  return {
    key: String(nextKey++),
    duration: step && 'waitMinutes' in step && step.waitMinutes ? workflowDuration(step.waitMinutes) : null,
    timing: step && 'timing' in step ? structuredClone(toRaw(step.timing)) : ({ reference: 'booking' } as const),
    action: step?.action ? { ...step.action } : ({ type: 'email' as const, emailId: '' } as WorkflowStep['action'])
  }
}
const state = reactive({
  kind: props.workflow?.kind ?? 'checkout',
  name: props.workflow?.name ?? '',
  purposeId: props.workflow?.kind === 'checkout' ? (props.workflow.purposeId ?? '') : '',
  triggers: props.workflow?.kind === 'checkout' ? props.workflow.triggers.map((trigger) => ({ ...trigger })) : [],
  signupTriggers:
    props.workflow?.kind === 'checkout'
      ? (
          props.workflow.signupTriggers ??
          (props.workflow.signupFormIds ?? []).map((formId): SignupTrigger => ({ formId, condition: null }))
        ).map((trigger) => ({ formId: trigger.formId, condition: trigger.condition ? { ...trigger.condition } : null }))
      : [],
  appointmentTrigger:
    props.workflow?.kind === 'appointment'
      ? { ...props.workflow.appointmentTrigger }
      : { productId: '', date: null as string | null },
  steps: props.workflow?.steps.map(makeStep) ?? [makeStep()]
})
const appointment = computed(() => state.kind === 'appointment')
const workflowForm = useTemplateRef('workflowForm')
const sequence = useTemplateRef<HTMLElement>('sequence')
const stepIds = computed(() => state.steps.map(({ key }) => key))
const sortingDisabled = computed(() => appointment.value || props.busy || state.steps.length < 2)
const draggingWait = ref(false)
const draggedWaitHeight = ref(0)
const { draggedId, orderedIds, start, over, finish, cancel } = useDragOrder({
  ids: stepIds,
  disabled: sortingDisabled,
  container: sequence,
  selector: '[data-workflow-step]'
})
const stepsById = computed(() => new Map(state.steps.map((step, index) => [step.key, { step, index }])))
const waitDropPosition = computed(() =>
  draggingWait.value && draggedId.value ? orderedIds.value.indexOf(draggedId.value) : -1
)
const displayedSteps = computed(() =>
  (waitDropPosition.value < 0 ? orderedIds.value : stepIds.value).map((id) => stepsById.value.get(id)!)
)
const reorderHelpId = useId()
const orderAnnouncement = ref('')
const schema = useProductFormSchema(
  computed(() => (appointment.value ? appointmentWorkflowSchema : checkoutEditorSchema)),
  (issue) => {
    if (
      ['duplicateTrigger', 'duplicateSignupTrigger', 'durationTooLong', 'beforeStartRequired'].includes(issue.message)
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
  props.emails
    .filter((email) => email.kind === (appointment.value ? 'appointment' : 'marketing'))
    .map((email) => ({ value: email.id, label: email.name }))
)
const appointmentPreviewSteps = computed(() =>
  state.steps.map(({ timing, action }) => ({
    timing,
    action: { type: 'email' as const, emailId: action.type === 'email' ? action.emailId : '' }
  }))
)
const segmentOptions = computed(() => props.segments.map(({ id, name }) => ({ value: id, label: name })))
const actionOptions = computed(() => [
  { value: 'email' as const, label: t('marketing.emailAction') },
  { value: 'add-to-segment' as const, label: t('marketing.segmentAction') }
])
const needsEmail = computed(() => state.steps.some(({ action }) => action.type === 'email'))
watch(
  () => state.kind,
  () => {
    for (const step of state.steps) {
      step.action = { type: 'email', emailId: '' }
    }
  }
)
function reorderSteps(ids: string[], movedId: string) {
  const position = ids.indexOf(movedId)
  if (position === stepIds.value.indexOf(movedId)) {
    return
  }
  state.steps = ids.map((id) => stepsById.value.get(id)!.step)
  workflowForm.value?.clear(/^steps\./)
  orderAnnouncement.value = t('marketing.actionMoved', { position: position + 1, count: ids.length })
}
function startActionDrag(event: DragEvent, id: string) {
  draggingWait.value = false
  start(event, id)
}
function startWaitDrag(event: DragEvent, id: string) {
  draggingWait.value = true
  draggedWaitHeight.value = (event.currentTarget as HTMLElement).offsetHeight
  start(event, id)
}
function moveWait(from: number, to: number) {
  const source = state.steps[from]
  const target = state.steps[to]
  if (!source?.duration || !target || from === to) {
    return
  }
  const previous = target.duration
  target.duration = source.duration
  source.duration = previous
  workflowForm.value?.clear(new RegExp(`^steps\\.(?:${from}|${to})\\.duration(?:\\.|$)`))
  orderAnnouncement.value = t(previous ? 'marketing.waitsSwapped' : 'marketing.waitMoved', { number: to + 1 })
}
function dropStep(event: DragEvent) {
  over(event)
  const result = finish()
  if (result) {
    event.preventDefault()
    event.stopPropagation()
    if (draggingWait.value) {
      moveWait(stepIds.value.indexOf(result.id), result.ids.indexOf(result.id))
    } else {
      reorderSteps(result.ids, result.id)
    }
  }
}
async function moveWaitByKey(index: number, delta: number) {
  const target = index + delta
  if (sortingDisabled.value || draggedId.value || !state.steps[target]) {
    return
  }
  moveWait(index, target)
  await nextTick()
  sequence.value
    ?.querySelector<HTMLElement>(`[data-workflow-step="${state.steps[target]!.key}"] [data-wait-handle]`)
    ?.focus({ preventScroll: true })
}
function moveStep(index: number, delta: number, event: KeyboardEvent) {
  const target = index + delta
  if (sortingDisabled.value || draggedId.value || target < 0 || target >= state.steps.length) {
    return
  }
  const ids = [...stepIds.value]
  const [id] = ids.splice(index, 1)
  ids.splice(target, 0, id!)
  reorderSteps(ids, id!)
  const handle = event.currentTarget as HTMLElement
  void nextTick(() => handle.focus({ preventScroll: true }))
}
function removeWait(index: number) {
  state.steps[index]!.duration = null
  workflowForm.value?.clear(new RegExp(`^steps\\.${index}\\.duration(?:\\.|$)`))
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
      @submit="emit('publish', $event.data)"
    >
      <UFormField name="name" :label="t('marketing.name')" required>
        <UInput v-model="state.name" class="w-full" />
      </UFormField>
      <UFormField name="kind" :label="t('marketing.workflowTriggerType')" required>
        <USelect
          v-model="state.kind"
          :disabled="!!workflow"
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
        required
      >
        <USelectMenu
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
      <MarketingAlert
        v-if="needsEmail && !options.length"
        color="warning"
        :title="t(appointment ? 'marketing.appointmentEmailRequired' : 'marketing.emailRequired')"
      >
        <template #actions>
          <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/emails">{{
            t('marketing.emails')
          }}</UButton>
        </template>
      </MarketingAlert>
      <UFormField name="steps" :label="t('marketing.workflowSequence')">
        <p :id="reorderHelpId" class="sr-only">{{ t('marketing.reorderHelp') }}</p>
        <p class="sr-only" role="status">{{ orderAnnouncement }}</p>
        <div ref="sequence" class="relative mx-auto mt-2 max-w-xl" @dragenter="over" @dragover="over" @drop="dropStep">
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
                <UFormField name="appointmentTrigger.productId" :label="t('marketing.appointmentProduct')" required>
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
                :busy="busy"
              />
            </li>
            <li
              v-for="({ step, index }, position) in displayedSteps"
              :key="step.key"
              :data-workflow-step="step.key"
              :draggable="!sortingDisabled"
              :class="{ 'products-sort-slot rounded-lg': waitDropPosition < 0 && draggedId === step.key }"
              @dragstart.self="startActionDrag($event, step.key)"
              @dragend="cancel"
            >
              <div class="flex justify-center py-2" aria-hidden="true">
                <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
              </div>
              <template v-if="!appointment">
                <div
                  v-if="waitDropPosition === position"
                  aria-hidden="true"
                  class="products-sort-slot flex items-center justify-center rounded-lg"
                  :style="{ height: `${draggedWaitHeight}px` }"
                >
                  <span v-if="step.duration && draggedId !== step.key" class="visible! text-sm text-muted">
                    {{ t('marketing.swapWaits') }}
                  </span>
                </div>
                <div
                  v-if="step.duration"
                  :draggable="!sortingDisabled"
                  :class="{
                    'pointer-events-none absolute opacity-0':
                      waitDropPosition === position || (waitDropPosition >= 0 && draggedId === step.key)
                  }"
                  class="space-y-3 rounded-lg border border-default bg-muted p-4"
                  @dragstart.self.stop="startWaitDrag($event, step.key)"
                  @dragend.stop="cancel"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <button
                        v-if="state.steps.length > 1"
                        type="button"
                        data-wait-handle
                        :disabled="sortingDisabled"
                        class="grid size-9 shrink-0 cursor-grab place-items-center rounded text-muted hover:text-default focus-visible:outline-2 focus-visible:outline-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
                        :aria-label="t('marketing.reorderWait', { number: position + 1 })"
                        :aria-describedby="reorderHelpId"
                        :title="t('marketing.reorderWait', { number: position + 1 })"
                        aria-keyshortcuts="ArrowUp ArrowDown"
                        @keydown.esc.stop.prevent="cancel"
                        @keydown.up.prevent="moveWaitByKey(index, -1)"
                        @keydown.down.prevent="moveWaitByKey(index, 1)"
                      >
                        <UIcon name="i-lucide-grip-vertical" class="size-5" aria-hidden="true" />
                      </button>
                      <UIcon name="i-lucide-clock-3" class="size-5 shrink-0 text-muted" aria-hidden="true" />
                      <span class="font-medium">{{ t('marketing.waitDuration') }}</span>
                    </div>
                    <UButton
                      type="button"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-x"
                      :aria-label="t('marketing.removeWait')"
                      :disabled="busy"
                      @click="removeWait(index)"
                    />
                  </div>
                  <MarketingWorkflowDuration v-model="step.duration" :field="`steps.${index}.duration`" />
                </div>
                <div
                  v-if="
                    waitDropPosition === position ||
                    (step.duration && !(waitDropPosition >= 0 && draggedId === step.key))
                  "
                  class="flex justify-center py-2"
                  aria-hidden="true"
                >
                  <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
                </div>
              </template>
              <div class="space-y-3 rounded-lg border border-default bg-default p-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <button
                      v-if="!appointment && state.steps.length > 1"
                      type="button"
                      :disabled="sortingDisabled"
                      class="grid size-9 shrink-0 cursor-grab place-items-center rounded text-muted hover:text-default focus-visible:outline-2 focus-visible:outline-primary active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
                      :aria-label="t('marketing.reorderAction', { number: position + 1 })"
                      :aria-describedby="reorderHelpId"
                      :title="t('marketing.reorderAction', { number: position + 1 })"
                      aria-keyshortcuts="ArrowUp ArrowDown"
                      @keydown.esc.stop.prevent="cancel"
                      @keydown.up.prevent="moveStep(index, -1, $event)"
                      @keydown.down.prevent="moveStep(index, 1, $event)"
                    >
                      <UIcon name="i-lucide-grip-vertical" class="size-5" aria-hidden="true" />
                    </button>
                    <UIcon
                      :name="step.action.type === 'email' ? 'i-lucide-mail' : 'i-lucide-tags'"
                      class="size-5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <p class="font-semibold">
                      {{ t(step.action.type === 'email' ? 'marketing.emailAction' : 'marketing.segmentAction') }}
                    </p>
                  </div>
                  <UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-x"
                    :aria-label="t('marketing.remove')"
                    :disabled="busy || state.steps.length === 1"
                    @click="state.steps.splice(index, 1)"
                  />
                </div>
                <UFormField v-if="!appointment" :name="`steps.${index}.action.type`" :label="t('marketing.actionType')">
                  <USelect
                    :model-value="step.action.type"
                    :items="actionOptions"
                    :disabled="busy"
                    class="w-full sm:w-auto"
                    @update:model-value="
                      step.action =
                        $event === 'email' ? { type: 'email', emailId: '' } : { type: 'add-to-segment', segmentId: '' }
                    "
                  />
                </UFormField>
                <UFormField
                  v-if="step.action.type === 'email'"
                  :name="'steps.' + index + '.action.emailId'"
                  :label="t('marketing.emailDefinition')"
                  required
                >
                  <USelectMenu
                    v-model="step.action.emailId"
                    :items="options"
                    value-key="value"
                    :placeholder="t('marketing.chooseEmail')"
                    :aria-label="t('marketing.emailDefinition')"
                    :disabled="!options.length"
                    class="w-full"
                  />
                </UFormField>
                <UFormField v-else :name="`steps.${index}.action.segmentId`" :label="t('marketing.segment')" required>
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
                  <UFormField :name="`steps.${index}.timing.reference`" :label="t('marketing.appointmentStepTiming')">
                    <USelect
                      :model-value="step.timing.reference"
                      :items="[
                        { value: 'booking', label: t('marketing.whenBooked') },
                        { value: 'before-start', label: t('marketing.beforeAppointment') }
                      ]"
                      :disabled="busy"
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
                  v-else-if="!step.duration"
                  type="button"
                  icon="i-lucide-clock-3"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :disabled="busy"
                  @click="step.duration = workflowDuration(0)"
                >
                  {{ t('marketing.addWait') }}
                </UButton>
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
        <div class="mx-auto mt-4 max-w-xl">
          <UButton
            type="button"
            icon="i-lucide-plus"
            color="neutral"
            variant="outline"
            :disabled="state.steps.length >= 20"
            @click="state.steps.push(makeStep())"
          >
            {{ t(appointment ? 'marketing.addStep' : 'marketing.addAction') }}
          </UButton>
        </div>
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton type="submit" :disabled="needsEmail && !options.length" :loading="busy">{{
          t(appointment && !workflow ? 'marketing.savePausedWorkflow' : 'marketing.publish')
        }}</UButton>
      </div>
    </UForm>
  </UCard>
  <MarketingAppointmentSchedulePreview
    v-if="previewOpen"
    v-model:open="previewOpen"
    :steps="appointmentPreviewSteps"
    :emails="emails"
    :trigger-date="state.appointmentTrigger.date"
    :product-id="state.appointmentTrigger.productId"
  />
</template>
