<script setup lang="ts">
import type { MarkdownStyle } from '../../shared/markdown-style'
import type { Product, ProductPreview, Locale } from '../../shared/types'
import { planLabels, subscriptionBenefits } from '../../shared/subscription-benefits'

const props = defineProps<{
  markdownStyle?: MarkdownStyle
  product: Product
  copy: ProductPreview['content']['en']
  editing: boolean
  languages: { value: Locale; label: string }[]
}>()
const titleHtml = computed(() => {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const subtitle = props.copy.subtitle?.trim()
  return `<h1>${escape(props.copy.title)}</h1>${subtitle ? `<h2>${escape(subtitle)}</h2>` : ''}`
})
const language = defineModel<Locale>('language', { required: true })
const benefits = computed(() => {
  const rights = props.product.subscription?.rights ?? []
  return subscriptionBenefits({ rights, rightLabels: planLabels(props.product.content, rights) }, language.value)
})
const emit = defineEmits<{ edit: []; editMedia: [] }>()
const { t } = useI18n()
const api = useProducts()
const previewImageId = computed(() => props.product.detailImageIds[0] || props.product.thumbnailImageId || '')
const hasDetailPreview = computed(() => !!props.product.detailImageIds[0])
</script>

<template>
  <UCard>
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="font-semibold">{{ t('products.productInformation') }}</h2>
        <USelect
          v-if="languages.length > 1"
          v-model="language"
          :items="languages"
          :disabled="editing"
          size="sm"
          :aria-label="t('products.contentLanguage')"
          class="w-36"
        />
      </div>
    </template>
    <div class="space-y-6">
      <div v-if="previewImageId" class="space-y-3">
        <div class="flex justify-end">
          <UButton size="sm" color="neutral" variant="soft" icon="i-lucide-pencil" @click="emit('editMedia')">{{
            t('products.editImages')
          }}</UButton>
        </div>
        <img
          :src="api.previewImageUrl(product.id, previewImageId, 'detail')"
          :alt="copy.title"
          class="w-full rounded-lg object-cover"
          :class="hasDetailPreview ? 'aspect-[4/3]' : 'aspect-square max-w-sm'"
          loading="lazy"
        />
      </div>
      <div
        v-else
        class="flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg bg-elevated/50 p-6 text-muted"
      >
        <UIcon name="i-lucide-image" class="size-8" />
        <p class="text-sm">{{ t('products.noImages') }}</p>
        <UButton color="neutral" variant="outline" icon="i-lucide-plus" class="mt-1" @click="emit('editMedia')">{{
          t('products.addImages')
        }}</UButton>
      </div>
      <slot v-if="editing" name="editor" />
      <template v-else>
        <div class="flex items-start justify-between gap-3">
          <ProductsMarkdown
            v-if="copy.title.trim()"
            :html="titleHtml"
            :theme="markdownStyle"
            class="product-title min-w-0 flex-1"
          />
          <p v-else class="flex min-w-0 items-center gap-2 text-sm text-muted">
            <UIcon name="i-lucide-languages" class="size-4 shrink-0" aria-hidden="true" />
            {{ t('products.noTranslation') }}
          </p>
          <UButton
            icon="i-lucide-pencil"
            color="neutral"
            variant="soft"
            class="shrink-0"
            :aria-label="t('products.editInformation')"
            :aria-expanded="editing"
            @click="emit('edit')"
          />
        </div>
        <div v-if="copy.summaryHtml" class="space-y-1">
          <h4 class="text-sm font-medium text-muted">{{ t('products.summary') }}</h4>
          <ProductsMarkdown :html="copy.summaryHtml" :theme="markdownStyle" />
        </div>
        <div class="space-y-1">
          <h4 class="text-sm font-medium text-muted">{{ t('products.description') }}</h4>
          <ProductsMarkdown v-if="copy.descriptionHtml" :html="copy.descriptionHtml" :theme="markdownStyle" />
          <p v-else class="flex min-w-0 items-center gap-2 text-sm text-muted">
            <UIcon name="i-lucide-languages" class="size-4 shrink-0" aria-hidden="true" />
            {{ t('products.noDescription') }}
          </p>
        </div>
        <div v-if="benefits.length" class="space-y-1">
          <h4 class="text-sm font-medium text-muted">{{ t('products.includedRights') }}</h4>
          <ul class="list-disc ps-5">
            <li v-for="(benefit, index) in benefits" :key="index">{{ benefit }}</li>
          </ul>
        </div>
        <div v-if="product.nextSteps[language]?.trim()" class="space-y-1 border-t border-default pt-4 text-sm">
          <h4 class="font-medium text-muted">{{ t('products.nextSteps') }}</h4>
          <p class="whitespace-pre-wrap break-words">{{ product.nextSteps[language] }}</p>
        </div>
        <div v-if="copy.secondaryCta?.trim()" class="border-t border-default pt-4">
          <h4 class="text-sm font-medium text-muted">{{ t('products.secondaryCta') }}</h4>
          <p class="mt-1 font-medium">{{ copy.secondaryCta }}</p>
        </div>
        <div v-if="copy.buyButtonLabel?.trim()" class="border-t border-default pt-4">
          <h4 class="text-sm font-medium text-muted">{{ t('products.buyButtonLabel') }}</h4>
          <UButton class="mt-2" icon="i-lucide-shopping-bag">{{ copy.buyButtonLabel }}</UButton>
        </div>
        <UButton
          v-if="product.videoUrl"
          :to="product.videoUrl"
          target="_blank"
          variant="outline"
          icon="i-lucide-play"
          >{{ t('products.watchPreview') }}</UButton
        >
      </template>
    </div>
  </UCard>
</template>

<style scoped>
.product-title :deep(h1) {
  margin-bottom: 0;
}
.product-title :deep(h2) {
  margin-top: 8px;
  margin-bottom: 0;
  font-size: calc(1.17em * var(--store-content-scale));
  font-weight: 400;
  line-height: 1.4;
  opacity: 0.85;
}
</style>
