<script setup lang="ts">
import type { Locale, MarketingEmailPreview } from '../../shared/types'

const props = defineProps<{
  copy: { subject: string; body: string }
  language: Locale
  fileNames?: string[]
  newsletter?: string
  appointment?: boolean
}>()
const { t } = useI18n()
const mobile = ref(false)
const message = shallowRef<MarketingEmailPreview>()
const failure = ref(false)
const source = computed(() => ({
  ...props.copy,
  locale: props.language,
  kind: props.appointment ? 'appointment' : 'marketing',
  fileNames: props.fileNames,
  newsletter: props.newsletter
}))
let generation = 0
let timeout: ReturnType<typeof setTimeout> | undefined
watch(
  source,
  (value) => {
    const current = ++generation
    clearTimeout(timeout)
    failure.value = false
    message.value = undefined
    if (!value.subject.trim() || !value.body.trim()) {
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
        }
      } catch {
        if (current === generation) {
          failure.value = true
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
      <strong>{{ t('marketing.previewEmail') }}</strong>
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
    <div
      v-if="message"
      class="mx-auto overflow-hidden rounded-md border border-default bg-white"
      :style="{ maxWidth: mobile ? '360px' : '100%' }"
    >
      <iframe
        :srcdoc="message.html"
        :lang="language"
        sandbox=""
        referrerpolicy="no-referrer"
        class="h-[32rem] w-full"
        :title="t('marketing.previewEmail')"
      />
    </div>
    <p v-else class="mk-note py-6">
      {{
        t(
          failure
            ? 'marketing.loadFailed'
            : !copy.subject || !copy.body
              ? 'marketing.studio.previewEmpty'
              : 'marketing.studio.loading'
        )
      }}
    </p>
  </section>
</template>
