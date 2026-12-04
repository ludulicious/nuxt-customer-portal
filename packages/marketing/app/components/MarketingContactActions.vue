<script setup lang="ts">
import { z } from 'zod'
import type { CheckoutMarketingOptions } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type { Contact } from '../../shared/types'
import { idSchema, topicInvitationSchema } from '../../shared/validation'

const props = defineProps<{
  contact: Contact
  options?: CheckoutMarketingOptions
  optionsError: boolean
  refresh: () => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const api = useMarketing()
const tab = ref('segments')
const busy = ref(false)
const failure = ref('')
const notice = ref('')
const originalSegments = shallowRef(props.contact.segments)
const segments = reactive({ segmentIds: [...originalSegments.value] })
const invite = reactive<{ purposeId?: string }>({})
const workflow = reactive<{ workflowId?: string }>({})
const segmentsForm = z.object({ segmentIds: z.array(idSchema) })
const workflowForm = z.object({ workflowId: idSchema })
const inviteErrors: Record<string, string> = {
  INVITE_SENDER: 'marketing.invitation.senderRequired',
  INVITE_LIVE_STORE: 'marketing.invitation.liveStoreRequired',
  INVITE_UNAVAILABLE: 'marketing.invitation.unavailable',
  INVITE_ALREADY_CONFIRMED: 'marketing.invitation.alreadyConfirmed'
}

const tabs = computed(() => [
  { value: 'segments', slot: 'segments' as const, label: t('marketing.segments'), disabled: busy.value },
  { value: 'consent', slot: 'consent' as const, label: t('marketing.contactActions.consent'), disabled: busy.value },
  { value: 'workflows', slot: 'workflows' as const, label: t('marketing.workflows'), disabled: busy.value }
])
const segmentOptions = computed(() => props.options?.segments ?? [])
const segmentLabels = computed(() => segmentOptions.value.filter(({ id }) => segments.segmentIds.includes(id)))
const segmentChanges = computed(() => ({
  add: segments.segmentIds.filter((id) => !originalSegments.value.includes(id)),
  remove: originalSegments.value.filter((id) => !segments.segmentIds.includes(id))
}))
const purposes = computed(() => props.options?.purposes ?? [])
const confirmedTopics = computed(() => purposes.value.filter(({ id }) => props.contact.purposes.includes(id)))
const pendingTopics = computed(() => purposes.value.filter(({ id }) => props.contact.pendingInvitations.includes(id)))
const inviteOptions = computed(() =>
  purposes.value.filter(
    ({ id }) =>
      !props.contact.purposes.includes(id) &&
      !props.contact.withdrawnPurposes.includes(id) &&
      !props.contact.pendingInvitations.includes(id)
  )
)
const workflows = computed(() => props.options?.workflows ?? [])
const enrolledWorkflows = computed(() => workflows.value.filter(({ id }) => props.contact.workflows.includes(id)))
const workflowOptions = computed(() =>
  workflows.value.filter(
    ({ id, purposeId }) =>
      props.contact.status === 'confirmed' &&
      purposeId &&
      props.contact.purposes.includes(purposeId) &&
      !props.contact.workflows.includes(id)
  )
)
watch(tab, () => {
  failure.value = ''
  notice.value = ''
})

async function apply(action: () => Promise<string>) {
  if (busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    notice.value = await action()
    await props.refresh()
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = (code && inviteErrors[code]) || 'marketing.saveFailed'
  } finally {
    busy.value = false
  }
}

const saveSegments = () =>
  apply(async () => {
    const { segmentIds } = await api.changeContactSegments(props.contact.id, segmentChanges.value)
    originalSegments.value = segmentIds
    segments.segmentIds = [...segmentIds]
    return 'marketing.contactActions.segmentsSaved'
  })

const sendInvitation = ({ purposeId }: z.infer<typeof topicInvitationSchema>) =>
  apply(async () => {
    const { queued } = await api.inviteToTopic(props.contact.id, purposeId)
    invite.purposeId = undefined
    return queued ? 'marketing.invitation.queued' : 'marketing.invitation.alreadyPending'
  })

const enroll = ({ workflowId }: z.infer<typeof workflowForm>) =>
  apply(async () => {
    const { enrolled } = await api.enroll(workflowId, props.contact.id)
    workflow.workflowId = undefined
    return enrolled ? 'marketing.contactActions.workflowEnrolled' : 'marketing.contactActions.alreadyEnrolled'
  })
</script>

<template>
  <UModal
    v-if="open"
    v-model:open="open"
    :title="contact.name || contact.email"
    :description="contact.name ? contact.email : undefined"
    :dismissible="!busy"
    :close="!busy"
  >
    <template #body>
      <div class="space-y-4">
        <MarketingAlert v-if="optionsError" color="error" :title="t('marketing.loadFailed')" />
        <MarketingAlert v-else-if="failure" color="error" :title="t(failure)" />
        <MarketingAlert v-else-if="notice" color="success" :title="t(notice)" />
        <UTabs
          v-if="options"
          v-model="tab"
          :items="tabs"
          variant="link"
          :ui="{ list: 'justify-start', trigger: 'grow-0' }"
        >
          <template #segments>
            <UForm
              v-if="segmentOptions.length"
              :schema="segmentsForm"
              :state="segments"
              novalidate
              class="space-y-4"
              @submit="saveSegments"
            >
              <UFormField name="segmentIds" :label="t('marketing.contactActions.segmentMembership')">
                <USelectMenu
                  v-model="segments.segmentIds"
                  :items="segmentOptions"
                  value-key="id"
                  label-key="name"
                  multiple
                  :disabled="busy"
                  :aria-label="t('marketing.contactActions.segmentMembership')"
                  :placeholder="t('marketing.contactActions.chooseSegments')"
                  class="w-full"
                >
                  <template v-if="segmentLabels.length" #default>
                    <span class="flex min-w-0 flex-wrap gap-1">
                      <UBadge v-for="segment in segmentLabels" :key="segment.id" color="neutral" variant="subtle">
                        {{ segment.name }}
                      </UBadge>
                    </span>
                  </template>
                </USelectMenu>
              </UFormField>
              <div class="flex justify-end">
                <UButton
                  type="submit"
                  :loading="busy"
                  :disabled="!segmentChanges.add.length && !segmentChanges.remove.length"
                >
                  {{ t('marketing.contactActions.saveSegments') }}
                </UButton>
              </div>
            </UForm>
            <p v-else class="text-sm text-muted">{{ t('marketing.contactActions.noSegments') }}</p>
          </template>

          <template #consent>
            <div class="space-y-4">
              <section class="space-y-2">
                <h3 class="text-sm font-medium">{{ t('marketing.confirmedPurposes') }}</h3>
                <div v-if="confirmedTopics.length" class="flex flex-wrap gap-2">
                  <UBadge v-for="topic in confirmedTopics" :key="topic.id" color="neutral" variant="subtle">
                    {{ topic.name }}
                  </UBadge>
                </div>
                <p v-else class="text-sm text-muted">{{ t('marketing.noConfirmedPurposes') }}</p>
              </section>
              <section v-if="pendingTopics.length" class="space-y-2">
                <h3 class="text-sm font-medium">{{ t('marketing.invitation.pendingTopics') }}</h3>
                <div class="flex flex-wrap gap-2">
                  <UBadge v-for="topic in pendingTopics" :key="topic.id" color="neutral" variant="subtle">
                    {{ topic.name }}
                  </UBadge>
                </div>
              </section>
              <section class="space-y-2 border-t border-default pt-4">
                <h3 class="text-sm font-medium">{{ t('marketing.invitation.action') }}</h3>
                <p v-if="contact.invitationBlocked" class="text-sm text-muted">
                  {{ t('marketing.invitation.unavailable') }}
                </p>
                <p v-else-if="!inviteOptions.length" class="text-sm text-muted">
                  {{ t('marketing.invitation.noTopics') }}
                </p>
                <UForm
                  v-else
                  :schema="topicInvitationSchema"
                  :state="invite"
                  novalidate
                  class="space-y-4"
                  @submit="sendInvitation($event.data)"
                >
                  <UFormField
                    name="purposeId"
                    :label="t('marketing.contactActions.topic')"
                    :help="t('marketing.invitation.help')"
                  >
                    <USelectMenu
                      v-model="invite.purposeId"
                      :items="inviteOptions"
                      value-key="id"
                      label-key="name"
                      :disabled="busy"
                      :aria-label="t('marketing.contactActions.topic')"
                      :placeholder="t('marketing.contactActions.chooseTopic')"
                      class="w-full"
                    />
                  </UFormField>
                  <div class="flex justify-end">
                    <UButton type="submit" :loading="busy" :disabled="!invite.purposeId">
                      {{ t('marketing.invitation.send') }}
                    </UButton>
                  </div>
                </UForm>
              </section>
            </div>
          </template>

          <template #workflows>
            <div class="space-y-4">
              <section v-if="enrolledWorkflows.length" class="space-y-2">
                <h3 class="text-sm font-medium">{{ t('marketing.contactActions.enrolledWorkflows') }}</h3>
                <div class="flex flex-wrap gap-2">
                  <UBadge v-for="item in enrolledWorkflows" :key="item.id" color="neutral" variant="subtle">
                    {{ item.name }}
                  </UBadge>
                </div>
              </section>
              <p v-if="!workflowOptions.length" class="text-sm text-muted">
                {{
                  t(
                    contact.purposes.length
                      ? 'marketing.noEligibleWorkflows'
                      : 'marketing.contactActions.consentRequired'
                  )
                }}
              </p>
              <UForm
                v-else
                :schema="workflowForm"
                :state="workflow"
                novalidate
                class="space-y-4"
                @submit="enroll($event.data)"
              >
                <UFormField name="workflowId" :label="t('marketing.workflow')">
                  <USelectMenu
                    v-model="workflow.workflowId"
                    :items="workflowOptions"
                    value-key="id"
                    label-key="name"
                    :disabled="busy"
                    :aria-label="t('marketing.workflow')"
                    :placeholder="t('marketing.contactActions.chooseWorkflow')"
                    class="w-full"
                  />
                </UFormField>
                <div class="flex justify-end">
                  <UButton type="submit" :loading="busy" :disabled="!workflow.workflowId">
                    {{ t('marketing.startWorkflow') }}
                  </UButton>
                </div>
              </UForm>
            </div>
          </template>
        </UTabs>
      </div>
    </template>
  </UModal>
</template>
