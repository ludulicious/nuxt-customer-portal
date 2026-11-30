<script setup lang="ts">
import { namedSchema } from '../../../../shared/validation'
import type { Segment } from '../../../../shared/types'

const { t } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('segments')
const editing = ref<string | null>()
const state = reactive({ name: '' })
const busy = ref(false)
const failure = ref(false)
function edit(segment?: Segment) {
  state.name = segment?.name ?? ''
  editing.value = segment?.id ?? null
  failure.value = false
}
async function save() {
  busy.value = true
  failure.value = false
  try {
    await api.saveSegment(state.name, editing.value ?? undefined)
    editing.value = undefined
    await Promise.all([refresh(), refreshNuxtData('marketing:options')])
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
    :title="t('marketing.segments')"
    icon="i-lucide-tags"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.segments.title')"
    :empty-description="t('marketing.emptyStates.segments.description')"
    :first-create-label="t('marketing.emptyStates.segments.action')"
    :create-label="t('marketing.newSegment')"
    :editing="editing !== undefined"
    :load-error="error ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @create="edit()"
  >
    <UCard v-if="editing !== undefined">
      <MarketingAlert v-if="failure" color="error" :title="t('marketing.saveFailed')" class="mb-3" />
      <UForm
        :schema="namedSchema"
        :state="state"
        novalidate
        class="flex flex-wrap items-end gap-3"
        @submit="save"
        @keydown.esc="editing = undefined"
      >
        <UFormField name="name" :label="t('marketing.name')" required><UInput v-model="state.name" /></UFormField>
        <UButton type="submit" :loading="busy">{{ t('marketing.save') }}</UButton>
        <UButton color="neutral" variant="outline" :disabled="busy" @click="editing = undefined">{{
          t('marketing.cancel')
        }}</UButton>
      </UForm>
    </UCard>
    <UCard v-for="segment in data?.items" :key="segment.id">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="font-semibold">{{ segment.name }}</h2>
          <p class="text-sm text-muted">{{ t('marketing.recipientCount', segment.recipients) }}</p>
        </div>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-pencil"
          :aria-label="t('marketing.edit')"
          @click="edit(segment)"
        />
      </div>
    </UCard>
  </MarketingList>
</template>
