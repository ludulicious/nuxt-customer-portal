<script setup lang="ts">
import type { MarketingEmail } from '../../../../shared/types'
import type { MarketingEmailInput } from '../../../../shared/validation'

const { t } = useI18n()
const api = useMarketing()
const { data, error, pending, query, refresh, search, setPage } = useMarketingCollection('emails')
const { data: settings, error: settingsError } = await useAsyncData('marketing:email-settings', api.emailSettings)
const editing = shallowRef<MarketingEmail | null>()
const busy = ref(false)
const failure = ref('')

function edit(email: MarketingEmail | null) {
  editing.value = email && email.id === editing.value?.id ? undefined : email
  failure.value = ''
}

async function save(input: MarketingEmailInput) {
  busy.value = true
  failure.value = ''
  try {
    await api.saveEmail(input, editing.value?.id)
    editing.value = undefined
    await Promise.all([refresh(), refreshNuxtData('marketing:email-options')])
  } catch (error) {
    failure.value = t(
      (error as { statusCode?: number }).statusCode === 409 ? 'marketing.duplicateEmail' : 'marketing.saveFailed'
    )
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <MarketingList
    v-model:search="search"
    :title="t('marketing.emails')"
    icon="i-lucide-file-text"
    :total="data?.total ?? 0"
    :page="query.page"
    :pending="pending"
    :filtered="!!query.search"
    :empty-title="t('marketing.emptyStates.emails.title')"
    :empty-description="t('marketing.emptyStates.emails.description')"
    :first-create-label="settings ? t('marketing.emptyStates.emails.action') : undefined"
    :create-label="settings ? t('marketing.newEmail') : undefined"
    :editing="editing !== undefined"
    :load-error="error || settingsError ? t('marketing.loadFailed') : undefined"
    @page="setPage"
    @create="edit(null)"
  >
    <MarketingEmailFields
      v-if="editing === null && settings"
      :email="null"
      :settings="settings"
      :busy="busy"
      :failure="failure"
      @save="save"
      @cancel="editing = undefined"
    />
    <template v-for="email in data?.items" :key="email.id">
      <UCard
        role="button"
        tabindex="0"
        class="cursor-pointer"
        :aria-expanded="editing?.id === email.id"
        @click="!busy && edit(email)"
        @keydown.enter.self.prevent="!busy && edit(email)"
        @keydown.space.self.prevent="!busy && edit(email)"
      >
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h2 class="break-words font-semibold">{{ email.name }}</h2>
            <p v-if="email.kind === 'appointment'" class="text-sm text-muted">
              {{ t('marketing.emailKinds.appointment') }}
            </p>
            <p class="text-sm text-muted">
              {{
                [
                  email.copy.en.subject && t('marketing.language.en'),
                  email.copy.nl.subject && t('marketing.language.nl')
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </p>
          </div>
          <UIcon name="i-lucide-pencil" class="size-4 shrink-0 text-muted" aria-hidden="true" />
        </div>
      </UCard>
      <MarketingEmailFields
        v-if="editing?.id === email.id && settings"
        :key="email.id + '-editor'"
        :email="editing"
        :settings="settings"
        :busy="busy"
        :failure="failure"
        @save="save"
        @cancel="editing = undefined"
      />
    </template>
  </MarketingList>
</template>
