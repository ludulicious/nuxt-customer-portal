<script setup lang="ts">
import { z } from 'zod'
import type { Contact, ContactAction, MarketingOptions } from '../../shared/types'
import { idSchema, topicInvitationSchema } from '../../shared/validation'

const props = defineProps<{
  contact: Contact
  action: Extract<ContactAction, 'invite' | 'enroll'>
  options?: MarketingOptions
  optionsError: boolean
  refresh: () => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const api = useMarketing()
const busy = ref(false)
const failure = ref('')
const notice = ref('')
const invite = reactive<{ purposeId?: string }>({})
const workflow = reactive<{ workflowId?: string }>({})
const workflowForm = z.object({ workflowId: idSchema })
const inviteSchema = useProductFormSchema(topicInvitationSchema, () => t('marketing.contactActions.chooseTopic'))
const workflowSchema = useProductFormSchema(workflowForm, () => t('marketing.contactActions.chooseWorkflow'))
const titles = {
  invite: 'marketing.invitation.action',
  enroll: 'marketing.startWorkflow'
}
const errors: Record<string, string> = {
  SELF_CONTACT: 'marketing.contactActions.selfEdit',
  INVITE_SENDER: 'marketing.invitation.senderRequired',
  INVITE_LIVE_STORE: 'marketing.invitation.liveStoreRequired',
  INVITE_UNAVAILABLE: 'marketing.invitation.unavailable',
  INVITE_ALREADY_CONFIRMED: 'marketing.invitation.alreadyConfirmed'
}
const purposes = computed(() => props.options?.purposes ?? [])
const pendingTopics = computed(() => purposes.value.filter(({ id }) => props.contact.pendingInvitations.includes(id)))
const inviteOptions = computed(() =>
  purposes.value
    .filter(
      ({ id }) =>
        !props.contact.purposes.includes(id) &&
        !props.contact.withdrawnPurposes.includes(id) &&
        !props.contact.pendingInvitations.includes(id)
    )
    .map(({ id, name }) => ({ id, name }))
)
const workflowOptions = computed(() =>
  (props.options?.workflows ?? []).filter(
    ({ id, purposeId }) =>
      props.contact.status === 'confirmed' &&
      purposeId &&
      props.contact.purposes.includes(purposeId) &&
      !props.contact.workflows.includes(id)
  )
)

async function apply(action: () => Promise<string>) {
  if (busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    const message = await action()
    await props.refresh()
    notice.value = message
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = (code && errors[code]) || 'marketing.saveFailed'
  } finally {
    busy.value = false
  }
}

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
    :title="t(titles[action])"
    :description="contact.name ? `${contact.name} · ${contact.email}` : contact.email"
    :dismissible="!busy"
    :close="!busy"
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <MarketingAlert v-if="optionsError" color="error" :title="t('marketing.loadFailed')" />
        <MarketingAlert v-else-if="failure" color="error" :title="t(failure)" />
        <MarketingAlert v-else-if="notice" color="success" :title="t(notice)" />
        <div v-if="action === 'invite' && options" class="space-y-4">
          <div v-if="pendingTopics.length" class="space-y-2">
            <h3 class="text-sm font-medium">{{ t('marketing.invitation.pendingTopics') }}</h3>
            <div class="flex flex-wrap gap-2">
              <MarketingColorBadge
                v-for="topic in pendingTopics"
                :key="topic.id"
                :label="topic.name"
                :color="topic.color"
                fallback="warning"
              />
            </div>
          </div>
          <p v-if="contact.invitationBlocked" class="text-sm text-muted">{{ t('marketing.invitation.unavailable') }}</p>
          <p v-else-if="!inviteOptions.length" class="text-sm text-muted">{{ t('marketing.invitation.noTopics') }}</p>
          <UForm
            v-else
            :schema="inviteSchema"
            :state="invite"
            :validate-on="['change']"
            novalidate
            class="space-y-4"
            @submit="sendInvitation($event.data)"
          >
            <UFormField
              name="purposeId"
              :label="t('marketing.contactActions.topic')"
              :help="t('marketing.invitation.help')"
              required
            >
              <USelectMenu
                v-model="invite.purposeId"
                :items="inviteOptions"
                value-key="id"
                label-key="name"
                :aria-label="t('marketing.contactActions.topic')"
                :disabled="busy"
                :placeholder="t('marketing.contactActions.chooseTopic')"
                class="w-full"
              />
            </UFormField>
            <div class="flex justify-end">
              <UButton type="submit" :loading="busy" :disabled="!invite.purposeId">{{
                t('marketing.invitation.send')
              }}</UButton>
            </div>
          </UForm>
        </div>
        <div v-else-if="action === 'enroll' && options">
          <p v-if="!workflowOptions.length" class="text-sm text-muted">
            {{
              t(contact.purposes.length ? 'marketing.noEligibleWorkflows' : 'marketing.contactActions.consentRequired')
            }}
          </p>
          <UForm
            v-else
            :schema="workflowSchema"
            :state="workflow"
            :validate-on="['change']"
            novalidate
            class="space-y-4"
            @submit="enroll($event.data)"
          >
            <UFormField name="workflowId" :label="t('marketing.workflow')" required>
              <USelectMenu
                v-model="workflow.workflowId"
                :items="workflowOptions"
                value-key="id"
                label-key="name"
                :aria-label="t('marketing.workflow')"
                :disabled="busy"
                :placeholder="t('marketing.contactActions.chooseWorkflow')"
                class="w-full"
              />
            </UFormField>
            <div class="flex justify-end">
              <UButton type="submit" :loading="busy" :disabled="!workflow.workflowId">{{
                t('marketing.startWorkflow')
              }}</UButton>
            </div>
          </UForm>
        </div>
      </div>
    </template>
  </UModal>
</template>
