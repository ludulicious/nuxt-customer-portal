<script setup lang="ts">
const { t, locale } = useI18n()
const { data, error, refresh } = await useAsyncData('marketing:overview', () =>
  $fetch<import('../../../../shared/workspace').MarketingOverview, string>('/api/marketing/admin/workspace')
)
const draft = computed(() => data.value?.draft)
const language = computed(() => (locale.value === 'nl' ? 'nl' : 'en'))
const subject = computed(
  () =>
    draft.value?.content.copy[language.value].subject ||
    draft.value?.content.copy.nl.subject ||
    draft.value?.content.copy.en.subject
)
const compose = computed(() => '/admin/marketing/mailings/' + (draft.value?.id || 'new'))
const date = (v: string, options: Intl.DateTimeFormatOptions) => new Date(v).toLocaleDateString(locale.value, options)
</script>

<template>
  <MarketingWorkspace :title="t('marketing.studio.overviewTitle')">
    <template #actions
      ><UButton icon="i-lucide-plus" variant="outline" to="/admin/marketing/mailings/new">{{
        t('marketing.newBroadcast')
      }}</UButton></template
    >
    <MarketingAlert v-if="error" color="error" :title="t('marketing.loadFailed')"
      ><template #actions
        ><UButton @click="refresh()">{{ t('marketing.studio.retry') }}</UButton></template
      ></MarketingAlert
    >
    <template v-else-if="data">
      <section class="mk-hero">
        <div class="mk-hero-copy">
          <span class="flex items-center gap-2 text-sm"
            ><UIcon name="i-lucide-pen-line" />{{
              t(draft ? 'marketing.studio.latestDraft' : 'marketing.broadcasts')
            }}</span
          >
          <h2>
            {{
              draft?.content.name || subject || t(draft ? 'marketing.studio.untitled' : 'marketing.studio.startTitle')
            }}
          </h2>
          <p class="mk-note">
            {{
              draft
                ? t('marketing.studio.edited', { date: date(draft.updatedAt, { day: 'numeric', month: 'long' }) })
                : t('marketing.studio.startHelp')
            }}
          </p>
          <UButton :to="compose" trailing-icon="i-lucide-arrow-right">{{
            t(draft ? 'marketing.studio.resume' : 'marketing.newBroadcast')
          }}</UButton>
        </div>
        <div aria-hidden="true" class="mk-art">
          <div class="mk-paper">
            <UIcon name="i-lucide-mail-open" class="text-primary" /><strong>{{
              subject || t('marketing.broadcasts')
            }}</strong
            ><i /><i /><i style="width: 48%" />
          </div>
        </div>
      </section>
      <div class="mk-grid">
        <section>
          <div class="mk-bar">
            <h2>{{ t('marketing.studio.recent') }}</h2>
            <UButton variant="link" trailing-icon="i-lucide-arrow-right" to="/admin/marketing/broadcasts">{{
              t('marketing.studio.allMail')
            }}</UButton>
          </div>
          <NuxtLink v-for="m in data.broadcasts" :key="m.id" :to="'/admin/marketing/broadcasts/' + m.id" class="mk-row">
            <div class="rounded-md bg-elevated px-3 py-1 text-center">
              <b>{{ date(m.createdAt, { day: '2-digit' }) }}</b
              ><small class="block uppercase">{{ date(m.createdAt, { month: 'short' }) }}</small>
            </div>
            <div class="mk-row-main">
              <strong>{{ m.name }}</strong>
              <MarketingColorBadge
                v-if="m.purpose"
                class="mt-1"
                :label="m.purpose"
                :color="m.purposeColor"
                fallback="primary"
              />
            </div>
            <div class="text-sm">
              {{ t('marketing.studio.delivered', { n: m.delivered })
              }}<small v-if="m.failed" class="block text-error">{{
                t('marketing.studio.failed', { n: m.failed })
              }}</small>
            </div>
            <UIcon name="i-lucide-chevron-right"
          /></NuxtLink>
          <p v-if="!data.broadcasts.length" class="mk-box mk-note">{{ t('marketing.studio.noMail') }}</p>
        </section>
        <section>
          <div class="mk-bar">
            <h2>{{ t('marketing.workflows') }}</h2>
          </div>
          <NuxtLink
            v-for="seq in data.sequences"
            :key="seq.id"
            class="mk-row"
            :to="'/admin/marketing/' + (seq.kind === 'guide' ? 'downloads/' : 'workflows/') + seq.id"
            ><span class="mk-icon"
              ><UIcon :name="seq.kind === 'guide' ? 'i-lucide-book-open' : 'i-lucide-list-tree'" /></span
            ><span class="mk-row-main"
              ><strong>{{ seq.name }}</strong
              ><span class="mk-note">{{
                t(seq.kind === 'guide' ? 'marketing.studio.requests' : 'marketing.studio.participants', {
                  n: seq.count
                })
              }}</span></span
            ><UIcon name="i-lucide-chevron-right"
          /></NuxtLink>
          <p v-if="!data.sequences.length" class="mk-note">{{ t('marketing.studio.noSeries') }}</p>
          <UButton class="mt-3" variant="link" to="/admin/marketing/workflows" trailing-icon="i-lucide-arrow-right">{{
            t('marketing.studio.allSeries')
          }}</UButton>
        </section>
      </div>
      <NuxtLink to="/admin/marketing/management" class="mk-tile mt-8"
        ><span class="mk-icon"><UIcon name="i-lucide-settings-2" /></span>
        <div class="flex-1">
          <strong>{{ t('marketing.studio.management') }}</strong>
          <p class="mk-note">{{ t('marketing.studio.manageHelp') }}</p>
        </div>
        <UIcon name="i-lucide-chevron-right"
      /></NuxtLink>
    </template>
  </MarketingWorkspace>
</template>
