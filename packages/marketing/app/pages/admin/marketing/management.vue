<script setup lang="ts">
const { t } = useI18n()
const { data } = await useAsyncData('marketing:overview', () =>
  $fetch<import('../../../../shared/workspace').MarketingOverview, string>('/api/marketing/admin/workspace')
)
const sections = [
  [
    ['segments', 'segments', 'users-round'],
    ['purposes', 'purposes', 'list-checks'],
    ['deliveries', 'deliveries', 'inbox']
  ],
  [
    ['templates', 'letters.templates', 'panels-top-left'],
    ['emails', 'emails', 'files'],
    ['signup-forms', 'signup.forms', 'clipboard-list'],
    ['settings', 'workspaceSettings', 'send']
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
          ><span class="mk-icon"><UIcon :name="'i-lucide-' + icon" /></span>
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
