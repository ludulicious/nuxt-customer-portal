<script setup lang="ts">
import type { CatalogProduct } from '../../shared/types'
import { formatMoney } from '../../shared/money'

const props = defineProps<{ product: CatalogProduct }>()
const { t } = useI18n()
const { isAuthenticated } = usePortalSession()
const terms = computed(() => props.product.plans?.[0])
const action = computed(() => t(terms.value?.interval === 'free' ? 'products.joinFree' : 'products.subscribe'))
const images = computed(() => {
  const { detailImages, images, thumbnailImage } = props.product
  if (detailImages.length) {
    return detailImages
  }
  if (images.length) {
    return images
  }
  return thumbnailImage ? [thumbnailImage] : []
})
</script>

<template>
  <section class="plan grid gap-8 md:grid-cols-2 md:items-start lg:gap-14">
    <div class="min-w-0 space-y-5">
      <img v-if="images[0]" :src="images[0]" :alt="product.title" class="w-full max-h-80 object-contain" />
      <h1 class="text-3xl font-semibold sm:text-4xl">{{ product.title }}</h1>
      <p v-if="product.subtitle" class="text-lg">{{ product.subtitle }}</p>
      <ProductsMarkdown v-if="product.summaryHtml" :html="product.summaryHtml" :theme="product.markdownStyle" />
      <ProductsMarkdown v-if="product.descriptionHtml" :html="product.descriptionHtml" :theme="product.markdownStyle" />
      <img v-for="url in images.slice(1)" :key="url" :src="url" :alt="product.title" loading="lazy" class="w-full" />
    </div>
    <UAlert v-if="!terms" :title="t('products.unavailable')" color="warning" />
    <aside v-else class="space-y-5">
      <div v-if="terms.trialDays" class="space-y-2">
        <h2 class="text-xl font-semibold">{{ t('products.trialOffer', { days: terms.trialDays }) }}</h2>
        <p>{{ t(terms.requireCard ? 'products.trialCard' : 'products.sub_noCard') }} {{ t('products.trialPaid') }}</p>
      </div>
      <div v-for="p in product.plans" :key="p.version" class="offer flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xl font-semibold">
            {{
              p.interval === 'free'
                ? t('products.sub_free')
                : formatMoney(p.amount, p.currency, product.locale) + ' / ' + t(`products.${p.interval}`)
            }}
          </p>
          <p class="text-sm">{{ t(p.interval === 'free' ? 'products.sub_noCard' : `products.${p.taxBehavior}`) }}</p>
        </div>
        <UButton
          :to="p.purchaseUrl"
          :aria-label="
            action +
            ' · ' +
            (p.interval === 'free' ? t('products.sub_free') : p.currency + ' / ' + t(`products.${p.interval}`))
          "
          trailing-icon="i-lucide-arrow-right"
          >{{ action }}</UButton
        >
      </div>
      <p v-if="terms.interval !== 'free'" class="text-sm">
        {{ t(terms.renew ? 'products.planRenewal' : 'products.sub_once') }}
      </p>
      <details class="space-y-2 text-sm">
        <summary class="cursor-pointer font-semibold">{{ t('products.sub_review') }}</summary>
        <p v-if="terms.interval === 'free'">{{ t('products.freeActivation') }}</p>
        <p v-else-if="terms.trialDays">{{ t('products.sub_trialCancel') }}</p>
        <p v-if="terms.interval !== 'free' && terms.renew">{{ t('products.cancelRenewal') }}</p>
        <p>{{ t(terms.changes ? 'products.planChangesAllowed' : 'products.planChangesDisabled') }}</p>
        <template v-if="terms.benefits.length">
          <p class="font-semibold">{{ t('products.includedRights') }}</p>
          <ul class="list-disc ps-5">
            <li v-for="(benefit, index) in terms.benefits" :key="index">{{ benefit }}</li>
          </ul>
        </template>
      </details>
      <p v-if="!isAuthenticated" class="text-sm">{{ t('products.subscriptionSignIn') }}</p>
    </aside>
  </section>
</template>

<style scoped>
.plan {
  color: var(--checkout-ink);
  overflow-wrap: anywhere;
}
.plan h1 {
  font-family: var(--checkout-display-font);
  color: var(--checkout-display);
}
.plan img,
.plan aside {
  border-radius: var(--checkout-radius);
}
.plan aside {
  padding: clamp(20px, 3vw, 32px);
  background: var(--checkout-surface);
  border: 1px solid var(--checkout-border);
}
.offer:not(:first-child) {
  padding-top: 20px;
  border-top: 1px solid var(--checkout-border);
}
</style>
