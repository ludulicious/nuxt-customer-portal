<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()
const tabs = computed(() => [
  { label: t('marketing.settings'), icon: 'i-lucide-mail', value: '/admin/marketing/settings' }
])
const activeTab = computed(() => route.path.replace(/\/$/, ''))
const selectTab = (value: string | number) => navigateTo(String(value))
</script>

<template>
  <ProductsShell :title="t('marketing.workspaceSettings')" icon="i-lucide-settings-2">
    <UTabs
      :model-value="activeTab"
      :items="tabs"
      :content="false"
      variant="link"
      :ui="{ list: 'justify-start overflow-x-auto overflow-y-hidden', trigger: 'grow-0 shrink-0' }"
      @update:model-value="selectTab"
    />
    <NuxtPage />
  </ProductsShell>
</template>
