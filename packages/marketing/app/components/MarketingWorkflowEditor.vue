<script setup lang="ts">
import type { MarketingEmailOption, WorkflowStep } from '../../shared/types'
import { workflowSchema, type WorkflowInput } from '../../shared/validation'

const props = defineProps<{ workflow?: WorkflowInput; emails: MarketingEmailOption[]; busy: boolean }>()
const emit = defineEmits<{ publish: [workflow: WorkflowInput]; cancel: [] }>()
const { t } = useI18n()
const schema = useProductFormSchema(workflowSchema, (issue) =>
  issue.path.at(-1) === 'emailId' ? t('marketing.chooseEmailRequired') : undefined
)
let nextKey = 0
function makeStep(step?: WorkflowStep) {
  return {
    key: nextKey++,
    waitMinutes: step?.waitMinutes ?? 0,
    action: { type: 'email' as const, emailId: step?.action.emailId ?? '' }
  }
}
const state = reactive({
  name: props.workflow?.name ?? '',
  steps: props.workflow?.steps.map(makeStep) ?? [makeStep()]
})
const options = computed(() => props.emails.map((email) => ({ value: email.id, label: email.name })))
function move(index: number, delta: number) {
  const [step] = state.steps.splice(index, 1)
  state.steps.splice(index + delta, 0, step!)
}
</script>

<template>
  <UCard class="scroll-mt-20" @keydown.esc.stop="!busy && emit('cancel')">
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-semibold">{{ t(workflow ? 'marketing.editWorkflow' : 'marketing.newWorkflow') }}</h2>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('marketing.cancel')"
          :disabled="busy"
          @click="emit('cancel')"
        />
      </div>
    </template>
    <UForm :schema="schema" :state="state" novalidate class="space-y-5" @submit="emit('publish', $event.data)">
      <UFormField name="name" :label="t('marketing.name')" required>
        <UInput v-model="state.name" class="w-full" />
      </UFormField>
      <MarketingAlert v-if="!emails.length" color="warning" :title="t('marketing.emailRequired')">
        <template #actions>
          <UButton color="neutral" variant="outline" size="sm" to="/admin/marketing/emails">{{
            t('marketing.emails')
          }}</UButton>
        </template>
      </MarketingAlert>
      <UFormField name="steps" :label="t('marketing.workflowSequence')">
        <ol class="mx-auto mt-2 max-w-xl">
          <li>
            <div class="flex items-start gap-3 rounded-lg bg-primary/5 p-4 ring-1 ring-inset ring-primary/25">
              <UIcon name="i-lucide-zap" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p class="font-semibold">{{ t('marketing.workflowTrigger') }}</p>
                <p class="text-sm text-muted">{{ t('marketing.workflowTriggerHelp') }}</p>
              </div>
            </div>
          </li>
          <li v-for="(step, index) in state.steps" :key="step.key">
            <div class="flex justify-center py-2" aria-hidden="true">
              <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
            </div>
            <div class="flex flex-wrap items-center gap-3 rounded-lg border border-default bg-muted px-4 py-2">
              <UIcon name="i-lucide-clock-3" class="size-5 shrink-0 text-muted" aria-hidden="true" />
              <UFormField
                :name="'steps.' + index + '.waitMinutes'"
                :label="t('marketing.waitMinutes')"
                class="min-w-0 flex-1"
              >
                <UInput v-model.number="step.waitMinutes" type="number" class="w-28" />
              </UFormField>
              <p class="text-sm text-muted">{{ t('marketing.waitZero') }}</p>
            </div>
            <div class="flex justify-center py-2" aria-hidden="true">
              <UIcon name="i-lucide-arrow-down" class="size-5 text-muted" />
            </div>
            <div class="space-y-3 rounded-lg border border-default bg-default p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-3">
                  <UIcon name="i-lucide-mail" class="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <p class="font-semibold">{{ t('marketing.emailAction') }}</p>
                </div>
                <div class="flex items-center">
                  <UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-arrow-up"
                    :aria-label="t('marketing.moveUp')"
                    :disabled="index === 0"
                    @click="move(index, -1)"
                  />
                  <UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-arrow-down"
                    :aria-label="t('marketing.moveDown')"
                    :disabled="index === state.steps.length - 1"
                    @click="move(index, 1)"
                  />
                  <UButton
                    type="button"
                    color="neutral"
                    variant="ghost"
                    icon="i-lucide-x"
                    :aria-label="t('marketing.remove')"
                    :disabled="state.steps.length === 1"
                    @click="state.steps.splice(index, 1)"
                  />
                </div>
              </div>
              <UFormField :name="'steps.' + index + '.action.emailId'" :label="t('marketing.emailDefinition')" required>
                <USelectMenu
                  v-model="step.action.emailId"
                  :items="options"
                  value-key="value"
                  :placeholder="t('marketing.chooseEmail')"
                  :aria-label="t('marketing.emailDefinition')"
                  :disabled="!options.length"
                  class="w-full"
                />
              </UFormField>
            </div>
          </li>
        </ol>
        <div class="mx-auto mt-4 max-w-xl">
          <UButton
            type="button"
            icon="i-lucide-plus"
            color="neutral"
            variant="outline"
            :disabled="state.steps.length >= 20"
            @click="state.steps.push(makeStep())"
          >
            {{ t('marketing.addStep') }}
          </UButton>
        </div>
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton type="submit" :disabled="!options.length" :loading="busy">{{ t('marketing.publish') }}</UButton>
      </div>
    </UForm>
  </UCard>
</template>
