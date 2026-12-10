<script setup lang="ts">
import { marketingResourceSchema, type MarketingDetail } from '../../../../../shared/records'
import { publishedBadgeColor } from '../../../../../shared/badge-colors'
import { idSchema, segmentSchema } from '../../../../../shared/validation'

definePageMeta({
  key: (route) => route.path,
  validate(route) {
    const resource = marketingResourceSchema.safeParse(route.params.resource)
    return (
      resource.success &&
      (route.params.id === 'new' ? resource.data !== 'contacts' : idSchema.safeParse(route.params.id).success)
    )
  }
})

const routes = {
  contacts: { title: 'contacts', icon: 'users', create: '' },
  workflows: { title: 'workflows', icon: 'workflow', create: 'newWorkflow' },
  'signup-forms': { title: 'signup.forms', icon: 'list-checks', create: 'signup.new' },
  segments: { title: 'segments', icon: 'tags', create: 'newSegment' },
  emails: { title: 'emails', icon: 'file-text', create: 'newEmail' },
  purposes: { title: 'purposes', icon: 'shield-check', create: 'newPurpose' },
  broadcasts: { title: 'broadcasts', icon: 'send', create: 'newBroadcast' }
}
const { t, locale } = useI18n()
const language = computed(() => (locale.value === 'nl' ? 'nl' : 'en'))
const api = useMarketing()
const toast = useToast()
const route = useRoute()
const resource = marketingResourceSchema.parse(route.params.resource)
const id = String(route.params.id)
const isNew = id === 'new'
if (resource === 'broadcasts' && isNew) {
  await navigateTo('/admin/marketing/mailings/new', { replace: true })
}
if (resource === 'emails') {
  await navigateTo('/admin/marketing/templates/' + (isNew ? 'new' : encodeURIComponent(id)), { replace: true })
}
const config = routes[resource]
const listPath = `/admin/marketing/${resource}`
const backTo = computed(() => {
  const value = route.query.returnTo
  return typeof value === 'string' && (value === listPath || value.startsWith(`${listPath}?`)) ? value : listPath
})
const {
  data: detail,
  pending,
  error,
  refresh
} = await useAsyncData<MarketingDetail | { resource: typeof resource; record: null }>(
  `marketing:record:${resource}:${id}`,
  () => (isNew ? Promise.resolve({ resource, record: null }) : api.record(resource, id))
)
const needsSettings = resource === 'signup-forms' || resource === 'emails' || resource === 'purposes'
const [settingsData, optionsData, emailsData] = await Promise.all([
  useAsyncData('marketing:email-settings', api.emailSettings, { immediate: needsSettings }),
  useAsyncData('marketing:options', api.options, { immediate: resource === 'signup-forms' }),
  useAsyncData('marketing:email-options', api.emailOptions, { immediate: resource === 'purposes' })
])
const settings = settingsData.data
const options = optionsData.data
const invitationEmails = computed(() => emailsData.data.value?.filter(({ kind }) => kind === 'topic-invitation') ?? [])
const contact = computed(() => (detail.value?.resource === 'contacts' ? detail.value.record : null))
const workflow = computed(() => (detail.value?.resource === 'workflows' ? detail.value.record : null))
const deletion = await useAsyncData(`marketing:workflow-deletion:${id}`, () => api.workflowDeletion(id), {
  immediate: resource === 'workflows' && !!workflow.value && !workflow.value.archived
})
const form = computed(() => (detail.value?.resource === 'signup-forms' ? detail.value.record : null))
const segment = computed(() => (detail.value?.resource === 'segments' ? detail.value.record : null))
const email = computed(() => (detail.value?.resource === 'emails' ? detail.value.record : null))
const purpose = computed(() => (detail.value?.resource === 'purposes' ? detail.value.record : null))
const broadcast = computed(() => (detail.value?.resource === 'broadcasts' ? detail.value.record : null))
const topic = computed(() => options.value?.purposes.find(({ id }) => id === form.value?.purposeId))
const signupCopy = computed(() => form.value?.copy[language.value])
const name = computed(() =>
  isNew
    ? t(`marketing.${config.create}`)
    : detail.value?.record?.name || contact.value?.email || t(`marketing.${config.title}`)
)
const detailSubtitle = computed(() => (contact.value?.name ? contact.value.email : undefined))
const mayEdit = computed(() => resource !== 'broadcasts' && !contact.value?.isSelf && !workflow.value?.archived)
const editing = computed(() => isNew || (mayEdit.value && route.query.edit === 'true'))
const busy = ref(false)
const failure = ref('')
const purposeFieldError = ref<'name' | 'invitationEmailId'>()
const previewOpen = ref(false)
const workflowConfirmationOpen = ref(false)
const workflowConfirmation = shallowRef<{ name: string; action: 'delete' | 'archive' }>()
const segmentState = reactive<{ name: string; color: string | null }>({ name: '', color: null })
const segmentFormSchema = useProductFormSchema(segmentSchema, (issue) =>
  issue.path[0] === 'color' ? t('marketing.badgeColor.invalid') : undefined
)
watch(
  editing,
  (open) => {
    failure.value = ''
    purposeFieldError.value = undefined
    if (open && resource === 'segments') {
      segmentState.name = segment.value?.name ?? ''
      segmentState.color = segment.value?.color ?? null
    }
  },
  { immediate: true }
)
useSeoMeta({ title: name })

const optionsError = computed(
  () =>
    (needsSettings && settingsData.error.value) ||
    (resource === 'signup-forms' && optionsData.error.value) ||
    (resource === 'purposes' && emailsData.error.value)
)
function editLocation(edit = false, recordId = id) {
  return {
    path: `${listPath}/${encodeURIComponent(recordId)}`,
    query: { returnTo: backTo.value === listPath ? undefined : backTo.value, edit: edit ? 'true' : undefined }
  }
}
function cancelEditing() {
  return navigateTo(isNew ? backTo.value : editLocation(), { replace: !isNew })
}
async function saved(recordId: string) {
  const optionsKey = {
    contacts: undefined,
    workflows: 'marketing:options',
    segments: 'marketing:options',
    purposes: 'marketing:options',
    'signup-forms': 'marketing:signup-form-options',
    emails: 'marketing:email-options',
    broadcasts: undefined
  }[resource]
  if (optionsKey) {
    await refreshNuxtData(optionsKey)
  }
  if (!isNew) {
    await refresh()
    if (resource === 'workflows') {
      await deletion.refresh()
    }
  }
  await navigateTo(editLocation(false, recordId), { replace: true })
}
const errorKeys: Record<string, string> = {
  SELF_CONTACT: 'marketing.contactActions.selfEdit',
  SIGNUP_PURPOSE_IN_USE: 'marketing.signup.purposeInUse',
  INVALID_SIGNUP_CONSENT_PURPOSE: 'marketing.signup.consentPurposeInvalid',
  SIGNUP_QUESTION_IN_USE: 'marketing.signup.questionInUse'
}
async function save(operation: () => Promise<{ id: string }>) {
  busy.value = true
  failure.value = ''
  purposeFieldError.value = undefined
  try {
    await saved((await operation()).id)
  } catch (error) {
    const cause = error as { statusCode?: number; data?: { data?: { code?: string } } }
    const code = cause.data?.data?.code
    if (code === 'DUPLICATE_PURPOSE' || code === 'INVALID_INVITATION_EMAIL') {
      purposeFieldError.value = code === 'DUPLICATE_PURPOSE' ? 'name' : 'invitationEmailId'
    } else {
      failure.value = t(
        resource === 'emails' && cause.statusCode === 409
          ? 'marketing.duplicateEmail'
          : (code && errorKeys[code]) || 'marketing.saveFailed'
      )
    }
  } finally {
    busy.value = false
  }
}
function refreshRecord() {
  return refresh()
}

const workflowActions = computed(() => [
  { label: t('marketing.edit'), icon: 'i-lucide-pencil', to: editLocation(true) },
  ...(deletion.data.value
    ? deletion.data.value.canDelete
      ? [
          {
            label: t('marketing.workflowLifecycle.delete'),
            icon: 'i-lucide-trash-2',
            onSelect: () => confirmWorkflow('delete')
          }
        ]
      : [
          {
            label: t('marketing.workflowLifecycle.archive'),
            icon: 'i-lucide-archive',
            onSelect: () => confirmWorkflow('archive')
          }
        ]
    : [])
])
function confirmWorkflow(action: 'delete' | 'archive') {
  if (workflow.value) {
    workflowConfirmation.value = { action, name: workflow.value.name }
    workflowConfirmationOpen.value = true
  }
}
async function applyWorkflowAction() {
  const confirmation = workflowConfirmation.value
  if (!confirmation) {
    return
  }
  busy.value = true
  failure.value = ''
  try {
    if (confirmation.action === 'delete') {
      await api.deleteWorkflow(id, confirmation.name)
      await refreshNuxtData('marketing:options')
      await navigateTo(backTo.value, { replace: true })
      await refreshNuxtData('marketing:workflows')
    } else {
      await api.archiveWorkflow(id)
      await Promise.all([refresh(), refreshNuxtData(['marketing:options', 'marketing:workflows'])])
    }
    toast.add({ title: t(`marketing.workflowLifecycle.${confirmation.action}Success`), color: 'success' })
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = t(
      code === 'WORKFLOW_ARCHIVE_REQUIRED'
        ? 'marketing.workflowLifecycle.archiveRequired'
        : code === 'WORKFLOW_NAME_CHANGED'
          ? 'marketing.workflowLifecycle.nameChanged'
          : 'marketing.saveFailed'
    )
    await Promise.all([refresh(), deletion.refresh()])
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ProductsShell :title="name" :subtitle="detailSubtitle" :icon="`i-lucide-${config.icon}`" stack-actions>
    <template #back>
      <UButton :to="backTo" icon="i-lucide-arrow-left" color="neutral" variant="link" class="w-fit px-0">
        {{ t('marketing.backToList', { list: t(`marketing.${config.title}`) }) }}
      </UButton>
    </template>
    <template v-if="detail?.record && mayEdit && !editing" #actions>
      <UDropdownMenu v-if="workflow" :items="workflowActions" :content="{ align: 'end' }">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-ellipsis-vertical"
          :aria-label="t('marketing.workflowLifecycle.actions')"
          :loading="busy"
        />
      </UDropdownMenu>
      <UButton v-else :to="editLocation(true)" color="neutral" variant="outline" icon="i-lucide-pencil">
        {{ t('marketing.edit') }}
      </UButton>
    </template>

    <div class="space-y-4">
      <USkeleton v-if="pending" class="h-28" />
      <MarketingAlert
        v-else-if="error"
        color="error"
        :title="t(error.statusCode === 404 ? 'marketing.recordNotFound' : 'marketing.loadFailed')"
      />
      <template v-else>
        <MarketingAlert v-if="optionsError || failure" color="error" :title="failure || t('marketing.loadFailed')" />
        <MarketingContactRecord
          v-if="contact"
          :contact="contact"
          :editing="editing"
          :refresh="refreshRecord"
          @saved="saved"
          @cancel="cancelEditing"
        />
        <MarketingWorkflowRecord
          v-else-if="resource === 'workflows'"
          :workflow="workflow"
          :editing="editing"
          :refresh="refreshRecord"
          @saved="saved"
          @cancel="cancelEditing"
        />
        <MarketingBroadcastComposer
          v-else-if="resource === 'broadcasts' && isNew"
          @queued="saved"
          @cancel="cancelEditing"
        />
        <template v-else-if="editing">
          <MarketingSignupFormEditor
            v-if="resource === 'signup-forms' && settings && options"
            :form="form"
            :settings="settings"
            :purposes="options.purposes"
            :busy="busy"
            @save="save(() => api.saveSignupForm($event, form?.id))"
            @cancel="cancelEditing"
          />
          <MarketingEmailFields
            v-else-if="resource === 'emails' && settings"
            :email="email"
            :settings="settings"
            :busy="busy"
            :failure="failure"
            @save="save(() => api.saveEmail($event, email?.id))"
            @cancel="cancelEditing"
          />
          <MarketingPurposeFields
            v-else-if="resource === 'purposes' && settings"
            :purpose="purpose"
            :settings="settings"
            :busy="busy"
            :field-error="purposeFieldError"
            :invitation-emails="invitationEmails"
            @save="save(() => api.savePurpose($event, purpose?.id))"
            @cancel="cancelEditing"
          />
          <UCard v-else-if="resource === 'segments'">
            <UForm
              :schema="segmentFormSchema"
              :state="segmentState"
              novalidate
              class="space-y-4"
              @submit="save(() => api.saveSegment($event.data, segment?.id))"
              @keydown.esc.stop="cancelEditing"
            >
              <UFormField name="name" :label="t('marketing.name')" required>
                <UInput v-model="segmentState.name" class="w-full" />
              </UFormField>
              <UFormField
                name="color"
                :label="t('marketing.badgeColor.label')"
                :description="t('marketing.badgeColor.help')"
              >
                <MarketingColorPicker
                  v-model="segmentState.color"
                  :preview-label="segmentState.name.trim() || t('marketing.segment')"
                  fallback="info"
                  :disabled="busy"
                />
              </UFormField>
              <div class="flex justify-end gap-2">
                <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="cancelEditing">
                  {{ t('marketing.cancel') }}
                </UButton>
                <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton>
              </div>
            </UForm>
          </UCard>
        </template>
        <UCard v-else-if="form">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <UBadge :color="publishedBadgeColor(form.published)" variant="subtle">{{
                t(form.published ? 'marketing.signup.published' : 'marketing.signup.draft')
              }}</UBadge>
              <MarketingColorBadge v-if="topic" :label="topic.name" :color="topic.color" fallback="primary" />
            </div>
            <div class="flex flex-wrap gap-2">
              <UButton
                v-if="form.published"
                color="neutral"
                variant="outline"
                :to="`/marketing/signup/${form.slug}`"
                target="_blank"
              >
                {{ t('marketing.signup.open') }}
              </UButton>
              <UButton
                v-if="topic && settings"
                color="neutral"
                variant="outline"
                icon="i-lucide-eye"
                @click="previewOpen = true"
              >
                {{ t('marketing.signup.previewAction') }}
              </UButton>
            </div>
          </div>
          <section v-if="signupCopy?.title" class="mt-4">
            <h2 class="text-sm font-semibold">{{ signupCopy.title }}</h2>
            <p v-if="signupCopy.description" class="whitespace-pre-line text-sm text-muted">
              {{ signupCopy.description }}
            </p>
          </section>
          <p v-else class="mt-4 text-sm text-muted">{{ t('marketing.translationMissing') }}</p>
        </UCard>
        <UCard v-else-if="segment">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <MarketingColorBadge :label="segment.name" :color="segment.color" fallback="info" />
              <span class="text-sm text-muted">{{ t('marketing.memberCount', segment.members) }}</span>
            </div>
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-users"
              :to="{ path: '/admin/marketing/contacts', query: { segmentId: segment.id } }"
            >
              {{ t('marketing.contacts') }}
            </UButton>
          </div>
          <MarketingGroupMember :group-id="segment.id" @changed="refresh()"
        /></UCard>
        <UCard v-else-if="email">
          <p class="mb-4 text-sm text-muted">{{ t(`marketing.emailKinds.${email.kind}`) }}</p>
          <dl>
            <dt class="text-sm font-semibold">{{ t('marketing.subject') }}</dt>
            <dd>{{ email.copy[language]?.subject || t('marketing.translationMissing') }}</dd>
          </dl>
        </UCard>
        <UCard v-else-if="purpose">
          <dl class="grid gap-4 sm:grid-cols-2">
            <div>
              <dt class="text-sm font-semibold">{{ t('marketing.badgeColor.label') }}</dt>
              <dd class="mt-1">
                <MarketingColorBadge :label="purpose.name" :color="purpose.color" fallback="primary" />
              </dd>
            </div>
            <div>
              <dt class="text-sm font-semibold">{{ t('marketing.purposeLabel') }}</dt>
              <dd>{{ purpose.label[language] || t('marketing.translationMissing') }}</dd>
            </div>
            <div>
              <dt class="text-sm font-semibold">{{ t('marketing.studio.recipients') }}</dt>
              <dd>
                {{ t('marketing.studio.subscriptions', { confirmed: purpose.confirmed, pending: purpose.pending }) }}
              </dd>
            </div>
            <div>
              <dt class="text-sm font-semibold">{{ t('marketing.studio.usedBy') }}</dt>
              <dd>{{ purpose.uses?.join(' · ') || t('marketing.studio.noUse') }}</dd>
            </div>
            <div v-if="purpose.invitationEmailId">
              <dt class="text-sm font-semibold">{{ t('marketing.invitationEmail') }}</dt>
              <dd>
                <NuxtLink
                  :to="`/admin/marketing/templates/${purpose.invitationEmailId}`"
                  class="text-primary underline"
                >
                  {{
                    invitationEmails.find(({ id }) => id === purpose?.invitationEmailId)?.name ||
                    t('marketing.emailDefinition')
                  }}
                </NuxtLink>
              </dd>
            </div>
          </dl>
        </UCard>
        <UCard v-else-if="broadcast">
          <p>{{ t('marketing.recipientCount', broadcast.recipients) }}</p>
          <UButton variant="link" :to="{ path: '/admin/marketing/deliveries', query: { broadcast: broadcast.id } }">{{
            t('marketing.deliveries')
          }}</UButton>
          <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <MarketingColorBadge
              v-if="broadcast.segment"
              :label="broadcast.segment"
              :color="broadcast.segmentColor"
              fallback="info"
            />
            <span v-else>{{ t('marketing.studio.allSubscribed') }}</span>
            <MarketingColorBadge
              v-if="broadcast.purpose"
              :label="broadcast.purpose"
              :color="broadcast.purposeColor"
              fallback="primary"
            />
            <span>{{ new Date(broadcast.createdAt).toLocaleString(locale) }}</span>
          </div>
        </UCard>
      </template>
    </div>
  </ProductsShell>

  <ConfirmationModal
    v-if="workflowConfirmationOpen && workflowConfirmation"
    v-model:open="workflowConfirmationOpen"
    :title="`marketing.workflowLifecycle.${workflowConfirmation.action}`"
    :message="`marketing.workflowLifecycle.${workflowConfirmation.action}Confirmation`"
    :message-params="{ name: workflowConfirmation.name }"
    :confirm-text="`marketing.workflowLifecycle.${workflowConfirmation.action}`"
    :confirm-color="workflowConfirmation.action === 'delete' ? 'error' : 'primary'"
    :cancel-text="t('marketing.cancel')"
    @confirm="applyWorkflowAction"
  />

  <MarketingSignupFormPreview
    v-if="previewOpen && form && topic && settings"
    v-model:open="previewOpen"
    :draft="form"
    :topic="topic"
    :purposes="options?.purposes ?? []"
    :initial-language="language"
  />
</template>
