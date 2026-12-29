<script setup lang="ts">
import { authClient, type AuthSessionResponse } from '@nuxt-customer-portal/core/app/utils/auth-client'
import { checkoutThemeStyle, defaultCheckoutAppearance } from '../../../../shared/checkout-appearance'
import { resolveCheckoutQuery } from '../../../../shared/checkout-query'
import { formatMoney } from '../../../../shared/money'

definePageMeta({ public: true, layout: 'store', key: (route) => route.fullPath, preserveOnOrganizationSwitch: true })
const route = useRoute()
const { t, locale, setLocale } = useI18n()
const { locale: language } = resolveCheckoutQuery(route.query)
if (locale.value !== language) {
  await setLocale(language)
}
useHead({
  title: () => t('products.subscriptionCheckout'),
  meta: [
    { name: 'referrer', content: 'no-referrer' },
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})
const slug = String(route.params.slug)
const back = { path: '/store/' + encodeURIComponent(slug), query: { locale: language } }
const user = useUserStore()
const api = useProducts()
const registrationOpen = useRuntimeConfig().public.portalAuth.registrationMode === 'open'
const signInOpen = ref(false)
const registering = ref(false)
const registrationKey = ref(0)
watch(
  () => user.isAuthenticated,
  (signedIn) => {
    if (signedIn && signInOpen.value) {
      signInOpen.value = false
      registrationKey.value++
    }
  }
)
const needsProfile = computed(
  () => registrationOpen && !user.activeOrganizationId && user.myOrganizations?.length === 0
)
const [product, session] = await Promise.all([api.catalog(slug, language).catch(() => null), authClient.getSession()])
await user.setSession(session.data as unknown as AuthSessionResponse | null)
const offer =
  product?.type === 'subscription' && product.id === route.query.plan
    ? product.plans?.find((p) => p.available && p.version === route.query.version)
    : undefined
const theme = checkoutThemeStyle(product?.checkoutAppearance ?? defaultCheckoutAppearance())
const flow = useSubscriptionReview({ enabled: !!offer })
const { account, allowed, busy, error, preview, refresh, saved, selected, trial } = flow
await refresh()

async function logout() {
  await authClient.signOut()
  registrationKey.value++
  signInOpen.value = false
  user.clearUserData()
}
</script>

<template>
  <main class="checkout-theme checkout-page" :style="theme">
    <div class="checkout-shell">
      <header class="checkout-header plan-header">
        <NuxtLink :to="back" class="checkout-back">← {{ t('products.backToProduct') }}</NuxtLink>
        <span class="checkout-wordmark">{{ product?.categoryDetails?.name || t('products.subscription') }}</span>
        <span class="checkout-secure" :class="{ 'checkout-test': product?.storeMode === 'sandbox' }">
          {{ t(product?.storeMode === 'sandbox' ? 'products.testCheckoutLabel' : 'products.secureCheckout') }}
        </span>
      </header>
      <UAlert
        v-if="!product || !offer"
        color="warning"
        :title="t(product ? 'products.sub_stale' : 'products.unavailable')"
      />
      <div v-else class="checkout-grid">
        <aside class="order-card space-y-5" aria-labelledby="order-title">
          <p class="checkout-eyebrow">{{ t('products.yourSelection') }}</p>
          <div :class="{ 'order-product': product.thumbnailImage }">
            <img v-if="product.thumbnailImage" :src="product.thumbnailImage" alt="" class="order-thumbnail" />
            <h1 id="order-title">{{ product.title }}</h1>
          </div>
          <div>
            <div class="order-price">
              <span>{{ t('products.amount') }}</span>
              <strong>{{
                offer.interval === 'free'
                  ? t('products.sub_free')
                  : formatMoney(offer.amount, offer.currency, language) + ' / ' + t(`products.${offer.interval}`)
              }}</strong>
            </div>
            <p class="order-tax">
              {{ t(offer.interval === 'free' ? 'products.sub_noCard' : `products.${offer.taxBehavior}`) }}
            </p>
          </div>
          <div v-if="offer.trialDays && !selected && !account" class="space-y-1 text-sm">
            <strong>{{ t('products.trialOffer', { days: offer.trialDays }) }}</strong>
            <p>
              {{ t(offer.requireCard ? 'products.trialCard' : 'products.sub_noCard') }} {{ t('products.trialPaid') }}
            </p>
          </div>
          <p v-if="offer.interval !== 'free'" class="text-sm">
            {{ t(offer.renew ? 'products.planRenewal' : 'products.sub_once') }}
          </p>
          <details v-if="offer.benefits.length" class="text-sm">
            <summary class="cursor-pointer font-semibold">{{ t('products.includedRights') }}</summary>
            <ul class="mt-2 list-disc ps-5">
              <li v-for="(benefit, index) in offer.benefits" :key="index">{{ benefit }}</li>
            </ul>
          </details>
        </aside>
        <section class="checkout-form-panel grid gap-5" aria-labelledby="checkout-title">
          <h2 id="checkout-title">{{ t('products.subscriptionCheckout') }}</h2>
          <div v-if="!user.isAuthenticated && !registrationOpen" class="billing-form">
            <p>{{ t('products.subscriptionSignIn') }}</p>
            <AuthenticationSignInForm embedded :redirect-to="route.fullPath" :redirect-on-success="false" />
          </div>
          <div v-else-if="!user.isAuthenticated" class="account-panel my-0!">
            <ProductsCheckoutLogin v-model:open="signInOpen" :disabled="registering" />
          </div>
          <div v-else class="account-panel my-0!">
            <div class="account-identity">
              <div class="min-w-0 wrap-anywhere">
                <span>{{ t('products.purchasingAs') }}</span>
                <strong>{{ user.currentUser?.email }}</strong>
              </div>
              <button type="button" class="text-action" :disabled="busy || registering" @click="logout">
                {{ t('products.logout') }}
              </button>
            </div>
            <fieldset v-if="!needsProfile && !registering" class="px-5 pb-5" :disabled="busy">
              <OrganizationSwitcher :show-create-button="false" />
            </fieldset>
          </div>
          <ProductsSubscriptionRegistration
            v-if="registering || (user.isAuthenticated ? needsProfile : registrationOpen)"
            v-show="!signInOpen"
            :key="registrationKey"
            v-model:busy="registering"
            :product-id="product.id"
            :family="offer.family"
            :version="offer.version"
          />
          <template v-else-if="user.isAuthenticated">
            <UAlert v-if="!allowed" color="info" :title="t('products.subscriptionManager')" />
            <div v-else-if="error" class="space-y-3">
              <UAlert color="error" :title="error" />
              <UButton variant="outline" :disabled="busy" @click="refresh">{{ t('common.refresh') }}</UButton>
            </div>
            <template v-else-if="selected">
              <div v-if="account?.billing" class="billing-form">
                <h3>{{ t('products.billingDetails') }}</h3>
                <div>
                  <strong>{{ account.billing.name }}</strong>
                  <p class="whitespace-pre-line wrap-anywhere">{{ account.billing.address }}</p>
                  <p v-if="account.billing.vatNumber">
                    {{ t('products.vatNumber') }} · {{ account.billing.vatNumber }}
                  </p>
                </div>
              </div>
              <UAlert
                v-if="offer.trialDays && !preview && !trial(selected)"
                color="warning"
                :title="t('products.trialNotAvailable')"
              />
              <ProductsSubscriptionConfirmation :flow="flow" checkout />
            </template>
            <template v-else-if="saved || (account && !busy)">
              <UAlert
                :color="saved ? 'success' : 'info'"
                :title="t(saved ? 'products.subscriptionReady' : 'products.subscriptionUnavailable')"
              />
              <UButton to="/subscriptions">{{ t('products.subscriptions') }}</UButton>
            </template>
            <UProgress v-else />
          </template>
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped src="../../../assets/css/checkout.css"></style>

<style scoped src="../../../assets/css/checkout-form.css"></style>
