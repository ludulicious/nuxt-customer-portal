<script setup lang="ts">
defineProps<{ title: string; icon: string; total: number; page: number; pending: boolean; error?: string }>()
const search = defineModel<string>('search', { required: true })
const emit = defineEmits<{ page: [page: number] }>()
const { t } = useI18n()
</script>

<template>
  <ProductsShell :title="title" :icon="icon">
    <template #actions><slot name="actions" /></template>
    <template #controls>
      <UInput
        v-model="search"
        :placeholder="t('marketing.search')"
        :aria-label="t('marketing.search')"
        icon="i-lucide-search"
        class="w-full sm:max-w-xs"
      />
      <UAlert v-if="error" class="mt-3" color="error" :title="error" />
    </template>
    <div class="space-y-3">
      <slot />
      <USkeleton v-if="pending" class="h-16" />
      <p v-else-if="!total" class="text-sm text-muted">{{ t('marketing.empty') }}</p>
    </div>
    <template #footer>
      <span>{{ t('marketing.records', total) }}</span>
      <UPagination
        v-if="total > 20"
        :page="page"
        :total="total"
        :items-per-page="20"
        :disabled="pending"
        @update:page="emit('page', $event)"
      />
    </template>
  </ProductsShell>
</template>
