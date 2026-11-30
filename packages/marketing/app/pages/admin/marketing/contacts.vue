<script setup lang="ts">
import { z } from 'zod'
import { idSchema } from '../../../../shared/validation'
import type { Contact } from '../../../../shared/types'

const { t } = useI18n()
const api = useMarketing()
const { search, data, pending, error, query, refresh, setPage } = useMarketingCollection('contacts')
const { data: options } = await useAsyncData('marketing:options', api.options)
const actionSchema = z.object({ action: z.enum(['segment', 'workflow']), id: idSchema })
const state = reactive({ action: 'segment' as 'segment' | 'workflow', id: '' })
const selected = ref<Contact>()
const busy = ref(false)
const failure = ref(false)
const choices = computed(() => {
  const items = state.action === 'segment' ? options.value?.segments : options.value?.workflows
  const already = state.action === 'segment' ? selected.value?.segments : selected.value?.workflows
  return (items ?? [])
    .filter((item) => !already?.includes(item.id))
    .map((item) => ({ value: item.id, label: item.name }))
})
watch(
  () => state.action,
  () => {
    state.id = ''
  }
)
function open(contact: Contact) {
  selected.value = selected.value?.id === contact.id ? undefined : contact
  state.id = ''
  state.action = 'segment'
  failure.value = false
}
async function change(contact: Contact, segmentId?: string) {
  busy.value = true
  failure.value = false
  try {
    if (segmentId) {
      await api.membership(segmentId, contact.id, false)
    } else if (state.action === 'segment') {
      await api.membership(state.id, contact.id, true)
    } else {
      await api.enroll(state.id, contact.id)
    }
    await refresh()
    selected.value = data.value?.items.find((item) => item.id === contact.id)
    state.id = ''
  } catch {
    failure.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.contacts')"
    icon="i-lucide-users"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.contacts.title')"
    :empty-description="t('marketing.emptyStates.contacts.description')"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
  >
    <UCard v-for="contact in data?.items" :key="contact.id">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="font-semibold">{{ contact.name || contact.email }}</h2>
          <p class="text-sm text-muted">{{ contact.email }}</p>
        </div>
        <div class="flex items-center gap-2">
          <UBadge color="neutral" variant="subtle">{{
            t(contact.customer ? 'marketing.customer' : 'marketing.prospect')
          }}</UBadge>
          <UBadge color="neutral" variant="subtle">{{ t(`marketing.status.${contact.status}`) }}</UBadge>
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            :aria-expanded="selected?.id === contact.id"
            @click="open(contact)"
            >{{ t('marketing.manage') }}</UButton
          >
        </div>
      </div>
      <div v-if="selected?.id === contact.id" class="mt-4 space-y-3 border-t border-default pt-4">
        <MarketingAlert v-if="failure" color="error" :title="t('marketing.saveFailed')" />
        <div v-if="contact.segments.length" class="flex flex-wrap gap-2">
          <UButton
            v-for="segment in options?.segments.filter((item) => contact.segments.includes(item.id))"
            :key="segment.id"
            color="neutral"
            variant="soft"
            size="sm"
            trailing-icon="i-lucide-x"
            :disabled="busy"
            :aria-label="t('marketing.removeSegment', { segment: segment.name })"
            @click="change(contact, segment.id)"
            >{{ segment.name }}</UButton
          >
        </div>
        <div v-if="contact.workflows.length" class="flex flex-wrap gap-2">
          <UBadge
            v-for="workflow in options?.workflows.filter((item) => contact.workflows.includes(item.id))"
            :key="workflow.id"
            color="neutral"
            variant="outline"
          >
            {{ workflow.name }}
          </UBadge>
        </div>
        <UForm
          v-if="contact.status === 'confirmed'"
          :schema="actionSchema"
          :state="state"
          novalidate
          class="flex flex-wrap items-end gap-3"
          @submit="change(contact)"
        >
          <UFormField name="action" :label="t('marketing.action')">
            <USelect
              v-model="state.action"
              :items="[
                { value: 'segment', label: t('marketing.addSegment') },
                { value: 'workflow', label: t('marketing.startWorkflow') }
              ]"
            />
          </UFormField>
          <UFormField name="id" :label="t(state.action === 'segment' ? 'marketing.segment' : 'marketing.workflow')">
            <USelect
              v-model="state.id"
              :items="choices"
              :placeholder="t('marketing.choose')"
              :disabled="!choices.length"
              class="min-w-40"
            />
          </UFormField>
          <UButton type="submit" :loading="busy" :disabled="!state.id">{{ t('marketing.apply') }}</UButton>
        </UForm>
        <p v-else class="text-sm text-muted">{{ t('marketing.confirmedOnly') }}</p>
      </div>
    </UCard>
  </MarketingList>
</template>
