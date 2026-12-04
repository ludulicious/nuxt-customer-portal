<script setup lang="ts">
import type { ContactWorkflowProgress } from '../../shared/types'

const props = defineProps<{ contactId: string; mode: 'history' | 'progress' }>()
const { t, locale } = useI18n()
const api = useMarketing()
const { data, status, error, refresh } = useAsyncData(
  `marketing:contact-activity:${props.contactId}`,
  (_app, { signal }) => api.contactActivity(props.contactId, signal),
  { lazy: true, server: false }
)
const dates = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }))
const formatDate = (date: string) => dates.value.format(new Date(date))
const copy = (key: string) => t(`marketing.contactActivity.${key}`)
const workflowRuns = computed(() =>
  (data.value?.workflows ?? []).map((run) => ({
    ...run,
    nextStep:
      run.state === 'active' || run.state === 'paused'
        ? run.steps.findIndex(({ status }) => status === 'queued') + 1
        : 0
  }))
)
const stepLabel = (run: ContactWorkflowProgress, step: ContactWorkflowProgress['steps'][number]) => {
  if (step.status === 'waiting' || (step.status === 'queued' && run.state === 'stopped')) {
    return copy(run.state === 'stopped' ? (step.type === 'email' ? 'notSent' : 'notRun') : 'waiting')
  }
  if (step.status === 'queued' && run.state === 'paused') {
    return copy('state.paused')
  }
  if (step.type !== 'email' && step.status === 'delivered') {
    return copy('state.completed')
  }
  return t(`marketing.status.${step.status}`)
}
const stepColor = (status: ContactWorkflowProgress['steps'][number]['status']) => {
  if (status === 'failed' || status === 'bounced' || status === 'complained') {
    return 'error'
  }
  if (status === 'delivered' || status === 'accepted') {
    return 'success'
  }
  return 'neutral'
}
</script>

<template>
  <div class="space-y-4">
    <USkeleton v-if="!data && (status === 'idle' || status === 'pending')" class="h-24" />
    <MarketingAlert v-else-if="error" color="error" :title="t('marketing.loadFailed')">
      <template #actions>
        <UButton size="sm" color="neutral" variant="outline" @click="refresh()">{{ copy('refresh') }}</UButton>
      </template>
    </MarketingAlert>
    <template v-else-if="data">
      <template v-if="mode === 'history'">
        <p v-if="!data.history.length" class="text-sm text-muted">{{ copy('noHistory') }}</p>
        <ol v-else class="divide-y divide-default">
          <li v-for="event in data.history" :key="event.id" class="space-y-1 py-3 first:pt-0 last:pb-0">
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 class="text-sm font-semibold">{{ copy(`event.${event.kind}`) }}</h3>
              <time class="text-sm text-muted" :datetime="event.occurredAt">{{ formatDate(event.occurredAt) }}</time>
            </div>
            <p class="text-sm text-muted">
              {{ event.topic || copy(event.kind === 'requested' ? 'checkoutSignup' : 'allTopics') }} ·
              {{ copy(`method.${event.method}`) }}<span v-if="event.actor"> · {{ event.actor }}</span>
            </p>
            <p v-if="event.wording" class="text-sm">{{ event.wording }}</p>
            <dl v-if="event.answers?.length" class="space-y-2 py-2 text-sm">
              <div v-for="answer in event.answers" :key="answer.questionId">
                <dt class="font-medium">
                  <PortalMarkdownView v-if="answer.labelHtml" :html="answer.labelHtml" />
                  <template v-else>{{ answer.label }}</template>
                </dt>
                <dd class="whitespace-pre-wrap">
                  {{
                    Array.isArray(answer.value)
                      ? answer.value.join(', ')
                      : typeof answer.value === 'boolean'
                        ? t(answer.value ? 'forms.yes' : 'forms.no')
                        : answer.value
                  }}
                </dd>
              </div>
            </dl>
          </li>
        </ol>
      </template>
      <template v-else>
        <p v-if="!workflowRuns.length" class="text-sm text-muted">{{ copy('noWorkflows') }}</p>
        <ul v-else class="space-y-3">
          <li v-for="run in workflowRuns" :key="run.id" class="rounded-md border border-default p-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold">{{ run.name }}</h3>
                <p class="text-sm text-muted">
                  {{ t('marketing.contactActivity.version', { number: run.revision }) }}
                  <template v-if="run.startedAt">
                    · {{ t('marketing.contactActivity.started', { date: formatDate(run.startedAt) }) }}</template
                  >
                  <template v-if="run.kind === 'appointment'"> · {{ copy('appointmentRun') }}</template>
                </p>
              </div>
              <UBadge color="neutral" variant="subtle">{{ copy(`state.${run.state}`) }}</UBadge>
            </div>
            <p v-if="run.nextStep" class="mt-2 text-sm text-muted">
              {{ t('marketing.contactActivity.nextStep', { step: run.nextStep, count: run.steps.length }) }}
            </p>
            <ol class="mt-3 divide-y divide-default border-t border-default">
              <li
                v-for="(step, index) in run.steps"
                :key="index"
                class="flex flex-wrap items-start justify-between gap-2 py-2 last:pb-0"
              >
                <div class="min-w-0">
                  <p class="break-words text-sm">
                    {{ index + 1 }}.
                    {{
                      step.type === 'wait'
                        ? t('marketing.waitDuration')
                        : step.type === 'add-to-segment'
                          ? t('marketing.segmentStep', { name: step.name })
                          : step.name || copy('emailStep')
                    }}
                  </p>
                  <time
                    v-if="step.dueAt && step.status === 'queued' && run.state !== 'stopped'"
                    class="text-xs text-muted"
                    :datetime="step.dueAt"
                  >
                    {{ t('marketing.contactActivity.due', { date: formatDate(step.dueAt) }) }}
                  </time>
                </div>
                <UBadge :color="stepColor(step.status)" variant="subtle">{{ stepLabel(run, step) }}</UBadge>
              </li>
            </ol>
          </li>
        </ul>
        <div class="flex justify-end">
          <UButton
            icon="i-lucide-refresh-cw"
            color="neutral"
            variant="outline"
            :loading="status === 'pending'"
            @click="refresh()"
          >
            {{ copy('refresh') }}
          </UButton>
        </div>
      </template>
    </template>
  </div>
</template>
