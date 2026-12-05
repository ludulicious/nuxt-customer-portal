<script setup lang="ts">
import type { PublicSignupForm } from '../../../../shared/types'
import type { SignupSubmission } from '../../../../shared/validation'

definePageMeta({ public: true, layout: false, key: (route) => route.fullPath })
const route = useRoute()
const slug = String(route.params.slug)
const path = `/api/marketing/signup/${encodeURIComponent(slug)}`
const requestedLocale = typeof route.query.locale === 'string' ? route.query.locale : undefined
const {
  data: form,
  error,
  refresh
} = await useAsyncData(`marketing:public-signup:${slug}:${requestedLocale ?? ''}`, () =>
  $fetch<PublicSignupForm, string>(path, { query: { locale: requestedLocale } })
)
if (!form.value) {
  throw createError({ statusCode: error.value?.statusCode ?? 404 })
}
const { t, loadLocaleMessages } = useI18n()
await loadLocaleMessages(form.value.locale)
const copy = (key: string) => t(`marketing.signup.${key}`, {}, { locale: form.value?.locale })
useHead(() => ({ title: form.value?.title, htmlAttrs: { lang: form.value?.locale } }))
const sent = ref<string>()
const requestId = ref('')
const busy = ref(false)
const failure = ref('')
async function submit(input: SignupSubmission) {
  const current = form.value
  if (!current || busy.value) {
    return
  }
  busy.value = true
  failure.value = ''
  try {
    const consentLabels = Object.fromEntries(
      current.questions.flatMap((question) =>
        question.type === 'marketing' && question.purposeLabel && input.answers?.[question.id] === true
          ? [[question.id, question.purposeLabel]]
          : []
      )
    )
    if (current.guide?.newsletterId && current.guide.newsletter && input.newsletter) {
      consentLabels[current.guide.newsletterId] = current.guide.newsletter
    }
    requestId.value ||= crypto.randomUUID()
    await $fetch<unknown, string>(path, {
      method: 'POST',
      body: {
        ...input,
        requestId: requestId.value,
        revision: current.revision,
        locale: current.locale,
        topic: current.topic,
        consentLabels
      }
    })
    sent.value = current.guide ? 'guideSent' : Object.keys(consentLabels).length ? 'sentMultiple' : 'sent'
  } catch (error) {
    const response = error as { statusCode?: number; data?: { data?: { code?: string } } }
    if (response.data?.data?.code === 'SIGNUP_FORM_CHANGED') {
      await refresh()
      failure.value = copy('changed')
    } else {
      failure.value = copy(response.statusCode === 429 ? 'rateLimited' : 'unavailable')
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main v-if="form" class="mx-auto max-w-lg p-6 sm:py-16">
    <nav v-if="form.languages.length > 1" class="mb-4 flex justify-end gap-3 text-sm">
      <NuxtLink
        v-for="language in form.languages"
        :key="language"
        :to="{ path: route.path, query: { locale: language } }"
        :aria-current="language === form.locale ? 'page' : undefined"
        :class="language === form.locale ? 'font-semibold' : 'text-muted underline'"
        >{{ language === 'nl' ? 'Nederlands' : 'English' }}</NuxtLink
      >
    </nav>
    <MarketingBrand v-if="form.guide" class="mb-6" />
    <UCard>
      <template #header
        ><UIcon v-if="form.guide" name="i-lucide-files" class="mb-3 size-8 text-primary" />
        <h1 class="font-serif text-3xl font-semibold">{{ form.title }}</h1>
      </template>
      <MarketingAlert v-if="sent" :title="copy(sent)" color="success" />
      <template v-else>
        <p v-if="form.description" class="mb-4 whitespace-pre-line text-sm text-muted">{{ form.description }}</p>
        <MarketingAlert v-if="failure" :title="failure" class="mb-4" color="error" />
        <MarketingSignupFields :form="form" :busy="busy" @submit="submit" />
      </template>
    </UCard>
  </main>
</template>
