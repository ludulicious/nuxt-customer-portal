<script setup lang="ts">
import { contactRoleBadgeColor, contactStatusBadgeColor } from '../../shared/badge-colors'
import type { Contact } from '../../shared/types'
import type { EditContactInput } from '../../shared/validation'

const props = defineProps<{
  contact: Contact & { isSelf: boolean }
  editing: boolean
  refresh: () => Promise<void>
}>()
const emit = defineEmits<{ saved: [id: string]; cancel: [] }>()
const { t } = useI18n()
const api = useMarketing()
const toast = useToast()
const { data: options, error } = await useAsyncData('marketing:options', api.options)
const segments = computed(() => options.value?.segments.filter(({ id }) => props.contact.segments.includes(id)) ?? [])
const topics = computed(() => options.value?.purposes.filter(({ id }) => props.contact.purposes.includes(id)) ?? [])
const action = ref<'invite' | 'enroll'>('invite')
const open = ref(false)
const tab = ref<'history' | 'progress'>('history')
const tabs = computed(() => [
  { label: t('marketing.contactActions.history'), value: 'history' },
  { label: t('marketing.contactActions.progress'), value: 'progress' }
])
const busy = ref(false)
const failure = ref('')

function openAction(value: typeof action.value) {
  action.value = value
  open.value = true
}
async function save(input: EditContactInput) {
  busy.value = true
  failure.value = ''
  try {
    await api.editContact(props.contact.id, input)
    toast.add({ title: t('marketing.contactActions.saved'), color: 'success' })
    emit('saved', props.contact.id)
  } catch (cause) {
    const code = (cause as { data?: { data?: { code?: string } } }).data?.data?.code
    failure.value = t(code === 'SELF_CONTACT' ? 'marketing.contactActions.selfEdit' : 'marketing.saveFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <MarketingAlert v-if="error || failure" color="error" :title="failure || t('marketing.loadFailed')" />
    <MarketingContactEditor
      v-if="editing && !contact.isSelf && options"
      :contact="contact"
      :options="options"
      :busy="busy"
      @save="save"
      @cancel="emit('cancel')"
    />
    <template v-else>
      <UCard>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            <UBadge :color="contactRoleBadgeColor(contact)" variant="subtle">{{
              t(contact.customer ? 'marketing.customer' : contact.client ? 'marketing.client' : 'marketing.prospect')
            }}</UBadge>
            <UBadge :color="contactStatusBadgeColor(contact.status)" variant="subtle">{{
              t(`marketing.status.${contact.status}`)
            }}</UBadge>
            <UBadge v-if="contact.isSelf" color="primary" variant="outline">{{
              t('marketing.contactActions.you')
            }}</UBadge>
          </div>
          <div v-if="!contact.isSelf" class="flex flex-wrap gap-2">
            <UButton color="neutral" variant="outline" icon="i-lucide-mail-plus" @click="openAction('invite')">
              {{ t('marketing.invitation.action') }}
            </UButton>
            <UButton color="neutral" variant="outline" icon="i-lucide-workflow" @click="openAction('enroll')">
              {{ t('marketing.startWorkflow') }}
            </UButton>
          </div>
        </div>
        <dl v-if="contact.firstName || contact.lastName || contact.phone" class="mt-4 flex flex-wrap gap-5">
          <div v-if="contact.firstName">
            <dt class="text-sm text-muted">{{ t('marketing.signup.firstName') }}</dt>
            <dd>{{ contact.firstName }}</dd>
          </div>
          <div v-if="contact.lastName">
            <dt class="text-sm text-muted">{{ t('marketing.signup.lastName') }}</dt>
            <dd>{{ contact.lastName }}</dd>
          </div>
          <div v-if="contact.phone">
            <dt class="text-sm text-muted">{{ t('marketing.studio.phone') }}</dt>
            <dd>{{ contact.phone }}</dd>
          </div>
        </dl>
        <div class="mt-5 grid gap-4 sm:grid-cols-2">
          <section>
            <h2 class="text-sm font-semibold">{{ t('marketing.contactActions.segmentMembership') }}</h2>
            <div v-if="segments.length" class="mt-2 flex flex-wrap gap-2">
              <NuxtLink v-for="segment in segments" :key="segment.id" :to="`/admin/marketing/segments/${segment.id}`">
                <MarketingColorBadge :label="segment.name" :color="segment.color" fallback="info" />
              </NuxtLink>
            </div>
            <p v-else class="mt-1 text-sm text-muted">{{ t('marketing.noContactSegments') }}</p>
          </section>
          <section>
            <h2 class="text-sm font-semibold">{{ t('marketing.confirmedTopics') }}</h2>
            <div v-if="topics.length" class="mt-2 flex flex-wrap gap-2">
              <MarketingColorBadge
                v-for="topic in topics"
                :key="topic.id"
                :label="topic.name"
                :color="topic.color"
                fallback="primary"
                variant="outline"
              />
            </div>
            <p v-else class="mt-1 text-sm text-muted">{{ t('marketing.noConfirmedTopics') }}</p>
          </section>
        </div>
      </UCard>
      <UCard>
        <UTabs v-model="tab" class="mb-4" :items="tabs" :content="false" variant="link" />
        <MarketingContactActivity :contact-id="contact.id" :mode="tab" />
      </UCard>
    </template>
    <MarketingContactActions
      v-if="open"
      v-model:open="open"
      :contact="contact"
      :action="action"
      :options="options"
      :options-error="!!error"
      :refresh="refresh"
    />
  </div>
</template>
