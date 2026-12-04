<script setup lang="ts">
import type { Workflow } from '../../../../shared/types'
import type { WorkflowInput } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('workflows')
const { data: emails, error: emailError } = await useAsyncData('marketing:email-options', api.emailOptions)
const { data: checkoutForms, error: triggerError } = await useAsyncData(
  'marketing:checkout-trigger-forms',
  api.checkoutTriggerForms
)
const { data: options, error: optionsError } = await useAsyncData('marketing:options', api.options)
const { data: signupForms, error: signupFormError } = await useAsyncData(
  'marketing:signup-form-options',
  api.signupFormOptions
)
const { data: appointmentProducts, error: appointmentError } = await useAsyncData(
  'marketing:appointment-products',
  api.appointmentProducts
)
const previewOpen = ref(false)
const previewWorkflow = shallowRef<Extract<Workflow, { kind: 'appointment' }>>()
function openPreview(workflow: Extract<Workflow, { kind: 'appointment' }>) {
  previewWorkflow.value = workflow
  previewOpen.value = true
}
const editing = shallowRef<Workflow | null>()
const busy = ref(false)
const failure = ref('')

function appointmentProductName(workflow: Workflow) {
  if (workflow.kind === 'appointment') {
    return appointmentProducts.value?.products?.find((product) => product.id === workflow.appointmentTrigger.productId)
      ?.name
  }
}

function openEditor(workflow: Workflow | null) {
  editing.value = workflow && editing.value?.id === workflow.id ? undefined : workflow
  failure.value = ''
}

function closeEditor() {
  editing.value = undefined
  failure.value = ''
}

async function change(input: WorkflowInput | Workflow) {
  busy.value = true
  failure.value = ''
  try {
    if ('paused' in input) {
      await api.pauseWorkflow(input.id, !input.paused)
    } else {
      await api.saveWorkflow(input, editing.value?.id)
      closeEditor()
    }
    await Promise.all([refresh(), refreshNuxtData('marketing:options')])
  } catch (error) {
    const cause = error as { data?: { data?: { code?: string } } }
    failure.value = t(
      cause.data?.data?.code === 'INVALID_CHECKOUT_TRIGGER'
        ? 'marketing.invalidCheckoutTrigger'
        : cause.data?.data?.code === 'INVALID_SIGNUP_TRIGGER'
          ? 'marketing.signup.invalidTrigger'
          : cause.data?.data?.code === 'INVALID_APPOINTMENT_PRODUCT'
            ? 'marketing.chooseAppointmentProduct'
            : cause.data?.data?.code === 'INVALID_WORKFLOW_SEGMENT'
              ? 'marketing.chooseSegment'
              : 'marketing.saveFailed'
    )
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.workflows')"
    icon="i-lucide-workflow"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.workflows.title')"
    :empty-description="t('marketing.emptyStates.workflows.description')"
    :first-create-label="t('marketing.emptyStates.workflows.action')"
    :create-label="t('marketing.newWorkflow')"
    :editing="editing !== undefined"
    :load-error="
      error || emailError || triggerError || optionsError || signupFormError || appointmentError
        ? t('marketing.loadFailed')
        : undefined
    "
    :action-error="failure"
    @page="setPage"
    @create="openEditor(null)"
  >
    <MarketingWorkflowEditor
      v-if="editing === null"
      :emails="emails ?? []"
      :purposes="options?.purposes ?? []"
      :segments="options?.segments ?? []"
      :checkout-forms="checkoutForms ?? []"
      :signup-forms="signupForms ?? []"
      :appointment-products="appointmentProducts?.products ?? null"
      :busy="busy"
      @publish="change"
      @cancel="closeEditor"
    />
    <template v-for="workflow in data?.items" :key="workflow.id">
      <UCard>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-semibold">{{ workflow.name }}</h2>
            <p class="text-sm text-muted">
              {{ t('marketing.workflowDetails', { revision: workflow.revision, enrolled: workflow.enrolled }) }}
            </p>
            <p v-if="workflow.kind === 'appointment'" class="text-sm text-muted">
              {{ t('marketing.appointmentWorkflow') }}
              <template v-if="appointmentProductName(workflow)">· {{ appointmentProductName(workflow) }}</template>
            </p>
            <p v-else class="text-sm text-muted">
              {{
                options?.purposes.find((purpose) => purpose.id === workflow.purposeId)?.name ??
                t('marketing.purposeUnassigned')
              }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              v-if="workflow.kind === 'appointment'"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-calendar-clock"
              @click="openPreview(workflow)"
              >{{ t('marketing.schedulePreview.title') }}</UButton
            >
            <UBadge v-if="workflow.paused" color="neutral" variant="subtle">{{ t('marketing.paused') }}</UBadge>
            <UButton size="sm" color="neutral" variant="outline" :disabled="busy" @click="change(workflow)">{{
              t(workflow.paused ? 'marketing.resume' : 'marketing.pause')
            }}</UButton>
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              :aria-label="t('marketing.edit')"
              :disabled="busy"
              :aria-expanded="editing?.id === workflow.id"
              @click="openEditor(workflow)"
            />
          </div>
        </div>
      </UCard>
      <MarketingWorkflowEditor
        v-if="editing?.id === workflow.id"
        :workflow="workflow"
        :emails="emails ?? []"
        :purposes="options?.purposes ?? []"
        :segments="options?.segments ?? []"
        :checkout-forms="checkoutForms ?? []"
        :signup-forms="signupForms ?? []"
        :appointment-products="appointmentProducts?.products ?? null"
        :busy="busy"
        @publish="change"
        @cancel="closeEditor"
      />
    </template>
  </MarketingList>
  <MarketingAppointmentSchedulePreview
    v-if="previewOpen && previewWorkflow"
    v-model:open="previewOpen"
    :steps="previewWorkflow.steps"
    :emails="emails ?? []"
    :trigger-date="previewWorkflow.appointmentTrigger.date"
    :published="{ id: previewWorkflow.id, revision: previewWorkflow.revision }"
  />
</template>
