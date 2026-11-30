<script setup lang="ts">
import { workflowSchema, type WorkflowInput } from '../../../../shared/validation'
import type { Workflow, WorkflowStep } from '../../../../shared/types'

const { t } = useI18n()
const api = useMarketing()
const { data, search, pending, error, query, refresh, setPage } = useMarketingCollection('workflows')
const editing = ref<string | null>()
const blankStep = (): WorkflowStep => ({
  waitMinutes: 0,
  copy: { en: { subject: '', body: '' }, nl: { subject: '', body: '' } }
})
const state = reactive<WorkflowInput>({ name: '', steps: [blankStep()] })
const busy = ref(false)
const failure = ref(false)
function edit(workflow?: Workflow) {
  state.name = workflow?.name ?? ''
  state.steps = workflow ? JSON.parse(JSON.stringify(workflow.steps)) : [blankStep()]
  editing.value = workflow?.id ?? null
  failure.value = false
}
function move(index: number, delta: number) {
  const [step] = state.steps.splice(index, 1)
  state.steps.splice(index + delta, 0, step!)
}
async function change(workflow?: Workflow) {
  busy.value = true
  failure.value = false
  try {
    if (workflow) {
      await api.pauseWorkflow(workflow.id, !workflow.paused)
    } else {
      await api.saveWorkflow(state, editing.value ?? undefined)
      editing.value = undefined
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
    :load-error="error ? t('marketing.loadFailed') : undefined"
    :action-error="failure ? t('marketing.saveFailed') : undefined"
    @page="setPage"
    @create="edit()"
  >
    <UCard v-if="editing !== undefined">
      <UForm
        :schema="workflowSchema"
        :state="state"
        novalidate
        class="space-y-4"
        @submit="change()"
        @keydown.esc="editing = undefined"
      >
        <UFormField name="name" :label="t('marketing.name')" required
          ><UInput v-model="state.name" class="w-full"
        /></UFormField>
        <UFormField name="steps" :label="t('marketing.steps')">
          <div
            v-for="(step, index) in state.steps"
            :key="index"
            class="mb-3 space-y-3 rounded-lg border border-default p-3"
          >
            <div class="flex flex-wrap items-end justify-between gap-3">
              <UFormField :name="`steps.${index}.waitMinutes`" :label="t('marketing.waitMinutes')" required>
                <UInput v-model.number="step.waitMinutes" type="number" />
              </UFormField>
              <div class="flex">
                <UButton
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-arrow-up"
                  :aria-label="t('marketing.moveUp')"
                  :disabled="index === 0"
                  @click="move(index, -1)"
                />
                <UButton
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-arrow-down"
                  :aria-label="t('marketing.moveDown')"
                  :disabled="index === state.steps.length - 1"
                  @click="move(index, 1)"
                />
                <UButton
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-x"
                  :aria-label="t('marketing.remove')"
                  :disabled="state.steps.length === 1"
                  @click="state.steps.splice(index, 1)"
                />
              </div>
            </div>
            <MarketingEmailFields v-model="step.copy" :field="`steps.${index}.copy`" />
          </div>
          <UButton
            icon="i-lucide-plus"
            size="sm"
            color="neutral"
            variant="outline"
            :disabled="state.steps.length >= 20"
            @click="state.steps.push(blankStep())"
            >{{ t('marketing.addStep') }}</UButton
          >
        </UFormField>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="outline" :disabled="busy" @click="editing = undefined">{{
            t('marketing.cancel')
          }}</UButton>
          <UButton type="submit" :loading="busy">{{ t('marketing.publish') }}</UButton>
        </div>
      </UForm>
    </UCard>
    <UCard v-for="workflow in data?.items" :key="workflow.id">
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
            @click="edit(workflow)"
          />
        </div>
      </div>
    </UCard>
  </MarketingList>
</template>
