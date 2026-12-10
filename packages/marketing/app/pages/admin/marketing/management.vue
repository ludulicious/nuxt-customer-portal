<script setup lang="ts">
const { t } = useI18n()
const { data } = await useAsyncData('marketing:overview', () =>
  $fetch<import('../../../../shared/workspace').MarketingOverview, string>('/api/marketing/admin/workspace')
)
const sections = [
  [
    ['segments', 'segments', 'i-lucide-users-round'],
    ['purposes', 'purposes', 'i-lucide-list-checks'],
    ['deliveries', 'deliveries', 'i-lucide-inbox']
  ],
  [
    ['templates', 'letters.templates', 'i-lucide-panels-top-left'],
    ['visual-styles', 'visualStyles.title', 'i-lucide-palette'],
    ['signup-forms', 'signup.forms', 'i-lucide-clipboard-list'],
    ['settings', 'workspaceSettings', 'i-lucide-send']
  ]
]
</script>

<template>
  <MarketingWorkspace
    :title="t('marketing.studio.management')"
    back="/admin/marketing"
    :description="t('marketing.studio.manageHelp')"
  >
    <NuxtLink v-if="data?.failures" class="mk-tile mb-6" to="/admin/marketing/deliveries?status=failed"
      ><UIcon name="i-lucide-mail-warning" class="text-warning" /><strong>{{
        t('marketing.studio.failed', { n: data.failures })
      }}</strong
      ><UIcon name="i-lucide-arrow-right"
    /></NuxtLink>
    <section v-for="(group, index) in sections" :key="index" class="mb-9">
      <h2 class="mb-4">{{ t(index ? 'marketing.studio.support' : 'marketing.studio.audienceDelivery') }}</h2>
      <div class="mk-tiles">
        <NuxtLink v-for="[route, key, icon] in group" :key="route" class="mk-tile" :to="'/admin/marketing/' + route"
          ><span class="mk-icon"><UIcon :name="icon" /></span>
          <div class="flex-1">
            <strong>{{ t(`marketing.${key}`) }}</strong>
            <p class="mk-note">{{ t(`marketing.studio.manage.${route}`) }}</p>
          </div>
          <UIcon name="i-lucide-chevron-right"
        /></NuxtLink>
      </div>
    </section>
  </MarketingWorkspace>
</template>
