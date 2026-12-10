<script setup lang="ts">
import { z } from 'zod'
import type { LetterCopy } from '../../shared/letter-design'
import type { VisualStyle } from '../../shared/visual-styles'
import type { Locale, MarketingEmailPreview } from '../../shared/types'

const props = defineProps<{
  copy: LetterCopy
  language: Locale
  fileIds?: string[]
  newsletter?: string
  invalidLayout?: boolean
  templateHtml?: string
  visualStyle?: Pick<VisualStyle, 'html' | 'accent' | 'signature' | 'fields' | 'baseLayout'>
  appointment?: boolean
}>()
const { t } = useI18n()
const toast = useToast()
const mobile = ref(false)
const message = shallowRef<MarketingEmailPreview>()
const failure = ref(false)
const pending = ref(false)
const source = computed(() => ({
  ...props.copy,
  locale: props.language,
  kind: props.appointment ? 'appointment' : 'marketing',
  downloadFileIds: props.fileIds,
  templateHtml: props.templateHtml,
  visualStyle: props.visualStyle,
  newsletter: props.newsletter
}))
const proofOpen = ref(false),
  proofBusy = ref(false),
  proofError = ref('')
const proof = reactive({ to: '' }),
  proofSchema = z.object({ to: z.email() })
let requestId = ''
function openProof() {
  proofError.value = ''
  requestId = crypto.randomUUID()
  proofOpen.value = true
}
watch(
  () => proof.to,
  () => {
    requestId = crypto.randomUUID()
    proofError.value = ''
  }
)
async function sendProof() {
  if (proofBusy.value) {
    return
  }
  proofBusy.value = true
  proofError.value = ''
  try {
    await $fetch<{ id: string }, string>('/api/marketing/admin/test-letter', {
      method: 'POST',
      body: { letter: source.value, to: proof.to, requestId }
    })
    proofOpen.value = false
    toast.add({ title: t('marketing.letters.sent', { address: proof.to }), color: 'success' })
  } catch (e) {
    proofError.value = t(
      (e as { statusCode?: number }).statusCode === 409 ? 'marketing.letters.noSender' : 'marketing.letters.sendFailed'
    )
  } finally {
    proofBusy.value = false
  }
}
let generation = 0
let timeout: ReturnType<typeof setTimeout> | undefined
watch(
  [source, () => props.invalidLayout] as const,
  ([value, invalid]) => {
    const current = ++generation
    clearTimeout(timeout)
    failure.value = false
    if (invalid) {
      failure.value = true
      pending.value = false
      return
    }
    pending.value = true
    if (props.templateHtml === undefined) {
      message.value = undefined
    }
    if (!value.subject.trim() || !value.body.trim()) {
      message.value = undefined
      pending.value = false
      return
    }
    timeout = setTimeout(async () => {
      try {
        const result = await $fetch<MarketingEmailPreview, string>('/api/marketing/admin/letter', {
          method: 'POST',
          body: value
        })
        if (current === generation) {
          message.value = result
          pending.value = false
        }
      } catch {
        if (current === generation) {
          failure.value = true
          pending.value = false
        }
      }
    }, 240)
  },
  { immediate: true, deep: true }
)
onScopeDispose(() => {
  ++generation
  clearTimeout(timeout)
})
</script>

<template>
  <section class="mk-box bg-elevated/40">
    <div class="mk-bar">
      <strong>{{ t(templateHtml !== undefined ? 'marketing.layouts.live' : 'marketing.previewEmail') }}</strong>
      <div class="flex gap-1">
        <UButton
          v-for="size in [false, true]"
          :key="String(size)"
          color="neutral"
          :variant="mobile === size ? 'soft' : 'ghost'"
          :icon="size ? 'i-lucide-smartphone' : 'i-lucide-monitor'"
          :aria-pressed="mobile === size"
          :aria-label="t(size ? 'marketing.studio.mobile' : 'marketing.studio.desktop')"
          @click="mobile = size"
        />
      </div>
    </div>
    <p v-if="failure && message" role="status" class="mb-3 text-sm text-muted">
      {{ t('marketing.layouts.previewPrevious') }}
    </p>
    <div v-if="message" class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <span class="text-sm font-medium">{{ message.subject }}</span
      ><UButton
        type="button"
        color="neutral"
        variant="outline"
        icon="i-lucide-send"
        :disabled="pending || failure"
        @click="openProof"
        >{{ t('marketing.letters.testSend') }}</UButton
      >
    </div>
    <UModal v-if="proofOpen" v-model:open="proofOpen" :title="t('marketing.letters.testSend')"
      ><template #body
        ><UForm :schema="proofSchema" :state="proof" novalidate class="space-y-4" @submit="sendProof">
          <UFormField name="to" :label="t('marketing.letters.testAddress')"
            ><UInput v-model.trim="proof.to" class="w-full" type="email" autocomplete="email"
          /></UFormField>
          <MarketingAlert v-if="proofError" color="error" :title="proofError" />
          <UButton type="submit" :loading="proofBusy" icon="i-lucide-send">{{
            t('marketing.letters.testSend')
          }}</UButton>
        </UForm></template
      ></UModal
    >
    <div
      v-if="message"
      class="mx-auto overflow-hidden rounded-md border border-default bg-white"
      :style="{ maxWidth: mobile ? '360px' : '720px' }"
    >
      <iframe
        :srcdoc="message.html"
        :lang="language"
        sandbox=""
        referrerpolicy="no-referrer"
        class="h-[44rem] w-full"
        :title="t('marketing.previewEmail')"
      />
    </div>
    <p v-else class="mk-note py-6">
      {{
        t(
          failure
            ? 'marketing.loadFailed'
            : !copy.subject.trim() || !copy.body.trim()
              ? 'marketing.studio.previewEmpty'
              : 'marketing.studio.loading'
        )
      }}
    </p>
  </section>
</template>
