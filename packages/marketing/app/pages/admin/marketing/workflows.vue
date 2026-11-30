<script setup lang="ts">
import type { Workflow } from '../../../../shared/types'
import type { WorkflowInput } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('workflows')
const { data: emails, error: emailError } = await useAsyncData('marketing:email-options', api.emailOptions)
const editing = shallowRef<Workflow | null>()
const busy = ref(false)
const failure = ref(false)

function openEditor(workflow: Workflow | null) {
  editing.value = workflow && editing.value?.id === workflow.id ? undefined : workflow
  failure.value = false
}

function closeEditor() {
  editing.value = undefined
  failure.value = false
}

async function change(input: WorkflowInput | Workflow) {
  busy.value = true
  failure.value = false
  try {
    if ('paused' in input) {
      await api.pauseWorkflow(input.id, !input.paused)
    } else {
      await api.saveWorkflow(input, editing.value?.id)
      closeEditor()
    }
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
    :load-error="error || emailError ? t('marketing.loadFailed') : undefined"
    :action-error="failure ? t('marketing.saveFailed') : undefined"
    @page="setPage"
    @create="openEditor(null)"
  >
    <MarketingWorkflowEditor
      v-if="editing === null"
      :emails="emails ?? []"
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
          </div>
          <div class="flex items-center gap-2">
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
        :busy="busy"
        @publish="change"
        @cancel="closeEditor"
      />
    </template>
  </MarketingList>
</template>
