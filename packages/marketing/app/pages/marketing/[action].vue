<script setup lang="ts">
import { permissionSchema } from '../../../shared/validation'

definePageMeta({ public: true, layout: false })
const route = useRoute()
const language = computed(() => (route.query.locale === 'nl' ? 'nl' : 'en'))
const { t, loadLocaleMessages } = useI18n()
await loadLocaleMessages(language.value)
const copy = (key: string) => t(`marketing.permission.${key}`, {}, { locale: language.value })
const action = route.params.action
if (action !== 'confirm' && action !== 'unsubscribe') {
  throw createError({ statusCode: 404 })
}
const state = { token: typeof route.query.token === 'string' ? route.query.token : '' }
const valid = permissionSchema.safeParse(state).success
const pending = ref(false)
const result = ref<'success' | 'invalid' | 'error'>()
useHead({
  htmlAttrs: { lang: language },
  meta: [
    { name: 'referrer', content: 'no-referrer' },
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})
async function submit() {
  pending.value = true
  try {
    const response = await $fetch<{ success: boolean }, string>(`/api/marketing/permission/${action}`, {
      method: 'POST',
      body: state
    })
    result.value = response.success ? 'success' : 'invalid'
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
      <template #header
        ><h1 class="text-xl font-semibold">{{ copy(action) }}</h1></template
      >
      <MarketingAlert v-if="!valid || result === 'invalid'" color="warning" :title="copy('invalid')" />
      <MarketingAlert v-else-if="result === 'success'" color="success" :title="copy(`${action}Success`)" />
      <template v-else>
        <MarketingAlert v-if="result === 'error'" class="mb-4" color="error" :title="copy('error')" />
        <UForm :schema="permissionSchema" :state="state" novalidate @submit="submit">
          <UButton type="submit" :loading="pending">{{ copy(action) }}</UButton>
        </UForm>
      </template>
    </UCard>
  </main>
</template>
