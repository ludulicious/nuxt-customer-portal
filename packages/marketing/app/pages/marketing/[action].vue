<script setup lang="ts">
import type { EmailPreferences } from '../../../shared/types'
import { permissionSchema } from '../../../shared/validation'

definePageMeta({ public: true, layout: false, key: (route) => route.fullPath })
const route = useRoute()
const language = computed(() => (route.query.locale === 'nl' ? 'nl' : 'en'))
const { t, loadLocaleMessages } = useI18n()
await loadLocaleMessages(language.value)
const copy = (key: string) => t(`marketing.permission.${key}`, {}, { locale: language.value })
const action = route.params.action
if (action !== 'confirm' && action !== 'confirm-topic' && action !== 'unsubscribe' && action !== 'preferences') {
  throw createError({ statusCode: 404 })
}
const confirmTopic = action === 'confirm-topic'
const confirmation = confirmTopic || action === 'confirm'
const unsubscribeAll = action === 'unsubscribe'
const state = { token: typeof route.query.token === 'string' ? route.query.token : '' }
const valid = permissionSchema.safeParse(state).success
const pending = ref(false)
const loading = ref(valid && !unsubscribeAll)
const result = ref<'success' | 'invalid' | 'error'>()
const topics = ref<EmailPreferences['topics']>([])
const fromSignup = ref(false)
const confirmHeading = computed(() => (fromSignup.value ? 'confirmSignup' : confirmTopic ? 'confirmTopic' : action))
const changed = ref(false)
useHead({
  title: computed(() => copy(confirmHeading.value)),
  htmlAttrs: { lang: language },
  meta: [
    { name: 'referrer', content: 'no-referrer' },
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})
if (import.meta.server) {
  useResponseHeader('Cache-Control').value = 'no-store'
}
onMounted(async () => {
  if (!loading.value) {
    return
  }
  try {
    const resource = confirmation ? `${action}-details` : 'preferences'
    const { preferences } = await $fetch<{ preferences: EmailPreferences | null }, string>(
      `/api/marketing/permission/${resource}`,
      { method: 'POST', body: state }
    )
    topics.value = preferences?.topics ?? []
    fromSignup.value = preferences?.fromSignup ?? false
    if (!preferences || (confirmation && !topics.value.length)) {
      result.value = 'invalid'
    }
  } catch {
    result.value = 'error'
  } finally {
    loading.value = false
  }
})

async function submit(purposeId?: string) {
  pending.value = true
  result.value = undefined
  try {
    const resource = purposeId
      ? 'unsubscribe-topic'
      : confirmation
        ? action
        : action === 'preferences'
          ? 'unsubscribe-preferences'
          : 'unsubscribe'
    const response = await $fetch<{ success: boolean }, string>(`/api/marketing/permission/${resource}`, {
      method: 'POST',
      body: { ...state, purposeId }
    })
    if (!response.success) {
      result.value = 'invalid'
    } else if (purposeId) {
      topics.value = topics.value.filter((topic) => topic.id !== purposeId)
      changed.value = true
    } else {
      result.value = 'success'
    }
  } catch {
    result.value = 'error'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="mx-auto max-w-lg p-6 sm:py-16">
    <UCard>
      <template #header>
        <h1 class="text-xl font-semibold">{{ copy(confirmHeading) }}</h1>
      </template>
      <USkeleton v-if="loading" class="h-16" />
      <MarketingAlert v-else-if="!valid || result === 'invalid'" color="warning" :title="copy('invalid')" />
      <MarketingAlert
        v-else-if="result === 'success'"
        color="success"
        :title="copy(confirmation ? 'confirmSuccess' : 'unsubscribeSuccess')"
      />
      <template v-else>
        <MarketingAlert v-if="result === 'error'" class="mb-4" color="error" :title="copy('error')" />
        <MarketingAlert v-if="changed" class="mb-4" color="success" :title="copy('topicWithdrawn')" />
        <p v-if="confirmation && topics.length" class="text-sm text-muted">
          {{ copy(fromSignup ? 'confirmSignupHelp' : confirmTopic ? 'confirmInvitedTopic' : 'confirmTopics') }}
        </p>
        <p v-if="action === 'preferences' && !topics.length && !result" class="mb-4 text-sm text-muted">
          {{ copy('noTopics') }}
        </p>
        <p v-if="unsubscribeAll" class="mb-4 text-sm text-muted">
          {{ copy('unsubscribeHelp') }}
        </p>
        <ul v-if="topics.length" class="my-4 divide-y divide-default rounded-md border border-default px-3">
          <li v-for="topic in topics" :key="topic.id" class="flex items-center justify-between gap-3 py-3">
            <span>{{ topic.label }}</span>
            <UButton
              v-if="action === 'preferences'"
              color="neutral"
              variant="outline"
              size="sm"
              :aria-label="t('marketing.permission.unsubscribeFrom', { topic: topic.label }, { locale: language })"
              :disabled="pending"
              @click="submit(topic.id)"
            >
              {{ copy('unsubscribeTopic') }}
            </UButton>
          </li>
        </ul>
        <UForm
          v-if="!confirmation || topics.length"
          :schema="permissionSchema"
          :state="state"
          novalidate
          class="flex flex-wrap items-center gap-3"
          @submit="submit()"
        >
          <UButton type="submit" :loading="pending">{{
            copy(confirmTopic ? 'confirmSubscription' : confirmation ? 'confirm' : 'unsubscribe')
          }}</UButton>
          <UButton
            v-if="unsubscribeAll"
            :to="{ path: '/marketing/preferences', query: { token: state.token, locale: language } }"
            color="neutral"
            variant="ghost"
            :disabled="pending"
          >
            {{ copy('manageTopics') }}
          </UButton>
        </UForm>
      </template>
    </UCard>
  </main>
</template>
