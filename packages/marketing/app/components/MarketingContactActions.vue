<script setup lang="ts">
import { z } from 'zod'
import type { CheckoutMarketingOptions } from '@nuxt-customer-portal/products/shared/checkout-forms'
import type { Contact, ContactAction } from '../../shared/types'
import { idSchema, topicInvitationSchema } from '../../shared/validation'

const props = defineProps<{
  contact: Contact
  action: ContactAction
  options?: CheckoutMarketingOptions
  optionsError: boolean
  refresh: () => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const api = useMarketing()
const toast = useToast()
const busy = ref(false)
const failure = ref('')
const notice = ref('')
const originalSegments = props.contact.segments
const edit = reactive({ segmentIds: [...props.contact.segments], removeOptIn: false })
const invite = reactive<{ purposeId?: string }>({})
const workflow = reactive<{ workflowId?: string }>({})
const editForm = z.object({ segmentIds: z.array(idSchema), removeOptIn: z.boolean() })
const workflowForm = z.object({ workflowId: idSchema })
const inviteSchema = useProductFormSchema(topicInvitationSchema, () => t('marketing.contactActions.chooseTopic'))
const workflowSchema = useProductFormSchema(workflowForm, () => t('marketing.contactActions.chooseWorkflow'))
const titles: Record<ContactAction, string> = {
  edit: 'marketing.contactActions.edit',
  invite: 'marketing.invitation.action',
  enroll: 'marketing.startWorkflow',
  history: 'marketing.contactActions.history',
  progress: 'marketing.contactActions.progress'
}
const errors: Record<string, string> = {
  SELF_CONTACT: 'marketing.contactActions.selfEdit',
  INVITE_SENDER: 'marketing.invitation.senderRequired',
  INVITE_LIVE_STORE: 'marketing.invitation.liveStoreRequired',
  INVITE_UNAVAILABLE: 'marketing.invitation.unavailable',
  INVITE_ALREADY_CONFIRMED: 'marketing.invitation.alreadyConfirmed'
}
const segmentOptions = computed(() => props.options?.segments ?? [])
const segmentLabels = computed(() => segmentOptions.value.filter(({ id }) => edit.segmentIds.includes(id)))
const segmentChanges = computed(() => ({
  add: edit.segmentIds.filter((id) => !originalSegments.includes(id)),
  remove: originalSegments.filter((id) => !edit.segmentIds.includes(id))
}))
const mayRemoveOptIn = computed(
  () => ['confirmed', 'pending'].includes(props.contact.status) || props.contact.pendingInvitations.length > 0
)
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
const workflowOptions = computed(() =>
  (props.options?.workflows ?? []).filter(
    ({ id, purposeId }) =>
      props.contact.status === 'confirmed' &&
      purposeId &&
      props.contact.purposes.includes(purposeId) &&
      !props.contact.workflows.includes(id)
  )
)

async function apply(action: () => Promise<string>, close = false) {
  if (busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  notice.value = ''
  try {
    const message = await action()
    await props.refresh()
    if (close) {
      toast.add({ title: t(message), color: 'success' })
      open.value = false
    } else {
      notice.value = message
    }
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = (code && errors[code]) || 'marketing.saveFailed'
  } finally {
    busy.value = false
  }
}

const save = ({ removeOptIn }: z.infer<typeof editForm>) =>
  apply(async () => {
    await api.editContact(props.contact.id, { segments: segmentChanges.value, removeOptIn })
    return 'marketing.contactActions.saved'
  }, true)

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
      <MarketingContactActivity
        v-if="action === 'history' || action === 'progress'"
        :contact-id="contact.id"
        :mode="action"
      />
      <div v-else class="space-y-4">
        <MarketingAlert v-if="optionsError" color="error" :title="t('marketing.loadFailed')" />
        <MarketingAlert v-else-if="failure" color="error" :title="t(failure)" />
        <MarketingAlert v-else-if="notice" color="success" :title="t(notice)" />
        <UForm
          v-if="action === 'edit' && options"
          :schema="editForm"
          :state="edit"
          novalidate
          class="space-y-4"
          @submit="save($event.data)"
        >
          <UFormField
            v-if="segmentOptions.length"
            name="segmentIds"
            :label="t('marketing.contactActions.segmentMembership')"
          >
            <USelectMenu
              v-model="edit.segmentIds"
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
          <p v-else class="text-sm text-muted">{{ t('marketing.contactActions.noSegments') }}</p>
          <section class="space-y-3 border-t border-default pt-4">
            <h3 class="text-sm font-medium">{{ t('marketing.contactFilters.optIn') }}</h3>
            <div class="flex flex-wrap gap-2">
              <UBadge color="neutral" variant="subtle">{{ t(`marketing.status.${contact.status}`) }}</UBadge>
              <UBadge v-for="topic in confirmedTopics" :key="topic.id" color="neutral" variant="outline">{{
                topic.name
              }}</UBadge>
            </div>
            <UFormField v-if="mayRemoveOptIn" name="removeOptIn">
              <UCheckbox
                v-model="edit.removeOptIn"
                :label="t('marketing.contactActions.removeOptIn')"
                :description="t('marketing.contactActions.removeOptInHelp')"
                :disabled="busy"
              />
            </UFormField>
          </section>
          <div class="flex justify-end gap-2">
            <UButton color="neutral" variant="outline" :disabled="busy" @click="open = false">{{
              t('marketing.cancel')
            }}</UButton>
            <UButton
              type="submit"
              :loading="busy"
              :disabled="!(segmentChanges.add.length || segmentChanges.remove.length || edit.removeOptIn)"
            >
              {{ t('marketing.save') }}
            </UButton>
          </div>
        </UForm>
        <div v-else-if="action === 'invite' && options" class="space-y-4">
          <div v-if="pendingTopics.length" class="space-y-2">
            <h3 class="text-sm font-medium">{{ t('marketing.invitation.pendingTopics') }}</h3>
            <div class="flex flex-wrap gap-2">
              <UBadge v-for="topic in pendingTopics" :key="topic.id" color="neutral" variant="subtle">{{
                topic.name
              }}</UBadge>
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
