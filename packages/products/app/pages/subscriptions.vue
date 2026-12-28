<script setup lang="ts">
import { z } from 'zod'
import type { Terms } from '../../shared/agreement'
import type { SubscriptionAccount, AccountPlan, ChangePreview } from '../../shared/subscription-account'
import { nextCharge } from '../../shared/subscription-account'
import { trialLength } from '../../shared/subscription-trial'
import { formatMoney } from '../../shared/money'
import { subscriptionBenefits } from '../../shared/subscription-benefits'

const { activeOrganizationId, activeOrganizationRole, activeOrganizationType } = usePortalSession()
const { t, locale } = useI18n()
const api = useSubscriptions()
const route = useRoute()
definePageMeta({ key: (route) => route.fullPath, preserveOnOrganizationSwitch: true })
const account = shallowRef<SubscriptionAccount>()
const error = ref(''),
  busy = ref(false),
  saved = ref(false)
const selected = shallowRef<Terms>(),
  preview = shallowRef<ChangePreview>()
const cancelling = ref(false)
const state = reactive({ choices: {} as Record<string, string>, agreed: false })
const confirmation = ref<HTMLElement>()
const charges = computed(() => (account.value?.subscriptions ?? []).map((s) => nextCharge(s.data)))
const schema = computed(() =>
  z.object({
    agreed: z.boolean().refine(Boolean, t('products.sub_required')),
    choices: z.object(
      Object.fromEntries(
        (account.value?.choices || []).map((field) => [
          field.key,
          z.string().refine((v) => field.options.includes(v), t('products.sub_required'))
        ])
      )
    )
  })
)
const current = (plan: Terms) => account.value?.subscriptions.find((s) => s.family === plan.family)
const trial = (plan: Terms) => trialLength(plan, current(plan)?.data)
const date = (v: string) => new Date(v).toLocaleString(locale.value)
const price = (p: Terms) =>
  p.interval === 'free'
    ? t('products.sub_free')
    : formatMoney(p.amount, p.currency, locale.value) + ' / ' + t(`products.${p.interval}`)
const allowed = computed(
  () => activeOrganizationType.value === 'CLIENT' && ['admin', 'owner'].includes(activeOrganizationRole.value || '')
)
const reset = () => {
  selected.value = undefined
  preview.value = undefined
  state.agreed = false
  state.choices = {}
  cancelling.value = false
}
let sequence = 0
async function refresh() {
  const seq = ++sequence
  account.value = undefined
  reset()
  error.value = ''
  if (!allowed.value) {
    return
  }
  try {
    const result = await api.account(locale.value, String(route.query.plan || ''))
    if (seq !== sequence || result.organizationId !== activeOrganizationId.value) {
      return
    }
    account.value = result
    if (route.query.plan && !saved.value) {
      const choice = result.plans.find((p) => p.productId === route.query.plan && p.version === route.query.version)
      if (!choice || result.overriddenVersions?.includes(choice.version)) {
        error.value = t('products.sub_stale')
      } else if (selectable(choice)) {
        await review(choice)
      }
    }
  } catch {
    if (seq === sequence) {
      error.value = t('products.loadFailed')
    }
  }
}
watch(
  [activeOrganizationId, activeOrganizationRole, activeOrganizationType, locale],
  () => {
    saved.value = false
    void refresh()
  },
  { flush: 'sync' }
)
const payload = (p: Terms) => ({
  productId: p.productId,
  version: p.version,
  family: p.family,
  revision: current(p)?.revision ?? 0,
  organizationId: account.value?.organizationId,
  trialDays: trial(p),
  amount: p.amount,
  choices: state.choices
})
function isChange(p: Terms) {
  const s = current(p)
  return (
    !!s &&
    !['expired', 'cancelled', 'pending'].includes(s.data.status) &&
    !(s.data.status === 'free' && p.interval !== 'free')
  )
}
async function review(plan: Terms, cancel = false) {
  reset()
  error.value = ''
  saved.value = false
  busy.value = true
  const seq = sequence
  try {
    const result = cancel || isChange(plan) ? await api.change({ ...payload(plan), cancel, confirm: false }) : undefined
    if (seq !== sequence) {
      return
    }
    preview.value = result
    selected.value = plan
    cancelling.value = cancel
    await nextTick()
    confirmation.value?.focus()
  } catch {
    if (seq === sequence) {
      error.value = t('products.sub_failed')
    }
  } finally {
    busy.value = false
  }
}
async function execute(method?: AccountPlan) {
  const plan = method?.data.terms || selected.value
  if (!plan || busy.value || account.value?.organizationId !== activeOrganizationId.value) {
    return
  }
  busy.value = true
  const seq = sequence
  error.value = ''
  try {
    const body = payload(plan)
    if (!method && preview.value) {
      const { date, amount, target } = preview.value
      await api.change({
        ...body,
        date,
        amount,
        targetVersion: target?.version || '',
        cancel: cancelling.value,
        confirm: true
      })
    } else {
      const result = await api.action(method ? 'method' : plan.interval === 'free' ? 'free' : 'checkout', body)
      if (result.url && seq === sequence) {
        return await navigateTo(result.url, { external: true })
      }
    }
    if (seq === sequence) {
      saved.value = true
      await refresh()
    }
  } catch {
    if (seq === sequence) {
      error.value = t('products.sub_failed')
    }
  } finally {
    busy.value = false
  }
}
function selectable(plan: Terms) {
  const s = current(plan)
  if (!s || ['cancelled', 'expired'].includes(s.data.status)) {
    return true
  }
  if (s.data.status === 'pending') {
    return plan.version === s.data.terms.version
  }
  return (
    !s.data.upgrade &&
    !s.data.scheduled &&
    s.data.terms.changes &&
    plan.version !== s.data.terms.version &&
    ['free', 'trialing', 'active'].includes(s.data.status) &&
    (s.data.status === 'free' || plan.interval === 'free' || s.data.terms.currency === plan.currency)
  )
}
await refresh()
</script>

<template>
  <ProductsShell icon="i-lucide-repeat" :title="t('products.subscriptions')">
    <template #actions
      ><UButton
        icon="i-lucide-refresh-cw"
        variant="outline"
        :aria-label="t('common.refresh')"
        :disabled="busy"
        @click="refresh"
    /></template>
    <div class="space-y-5 wrap-anywhere">
      <UAlert v-if="!allowed" color="warning" :title="t('products.sub_restricted')" />
      <UAlert v-if="error" color="error" :title="error" />
      <UAlert v-else-if="saved" color="success" :title="t('products.saved')" />
      <UAlert
        v-else-if="route.query.payment"
        color="info"
        :title="t(route.query.payment === 'cancelled' ? 'products.sub_abandoned' : 'products.sub_return')"
      />
      <template v-if="account">
        <UBadge v-if="account.mode === 'sandbox'" color="warning">Sandbox</UBadge>
        <UCard v-for="(s, index) in account.subscriptions" :key="s.family">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-semibold">{{ s.data.terms.title }}</h2>
            <UBadge>{{ t(`products.sub_${s.data.status}`) }}</UBadge>
          </div>
          <p>
            {{ price(s.data.terms) }}<span v-if="s.benefits.length"> · {{ s.benefits.join(' · ') }}</span>
          </p>
          <ProductsSubscriptionUsage :metrics="s.usage" />
          <p v-if="s.data.end">
            {{ t('products.sub_end') }} · {{ date(s.data.end) }}
            <span v-if="s.data.status === 'trialing'"
              >·
              {{
                t('products.sub_remaining', {
                  days: Math.max(0, Math.ceil((Date.parse(s.data.end) - Date.now()) / 86400000))
                })
              }}</span
            >
          </p>
          <p v-if="charges[index] && s.data.end">
            {{ t('products.sub_nextCharge') }} · {{ price(charges[index]!) }} ·
            {{ date(s.data.scheduled?.at || s.data.end) }} · {{ t(`products.${charges[index]!.taxBehavior}`) }}
          </p>
          <p v-if="s.data.scheduled">
            {{ t('products.sub_schedule') }} · {{ date(s.data.scheduled.at) }} ·
            {{ s.data.scheduled.terms?.title || t('products.sub_cancel') }}
          </p>
          <p v-else-if="s.data.upgrade">{{ t('products.sub_pending') }} · {{ s.data.upgrade.title }}</p>
          <p v-if="s.data.graceEnd">{{ t('products.sub_graceEnds') }} · {{ date(s.data.graceEnd) }}</p>
          <UAlert v-if="s.failed" color="warning" :title="t('products.sub_failed')" />
          <div class="mt-4 flex flex-wrap gap-2">
            <UButton v-if="s.canPay" variant="outline" :disabled="busy" @click="execute(s)">{{
              t('products.sub_method')
            }}</UButton>
            <UButton
              v-if="
                !['expired', 'pending', 'cancelled'].includes(s.data.status) &&
                !s.data.upgrade &&
                (!s.data.scheduled || (s.data.scheduled.terms && s.data.scheduled.terms.interval !== 'free'))
              "
              color="neutral"
              variant="outline"
              :disabled="busy"
              @click="review(s.data.terms, true)"
              >{{ t('products.sub_cancel') }}</UButton
            >
          </div></UCard
        >
        <ProductsSubscriptionInvoices :key="account.organizationId" />
        <div
          v-if="selected"
          ref="confirmation"
          tabindex="-1"
          class="scroll-mt-24 rounded-xl border border-primary p-5"
          @keydown.esc="reset"
        >
          <UForm :schema="schema" :state="state" novalidate class="space-y-3" @submit="execute()">
            <h2 class="font-semibold">{{ cancelling ? t('products.sub_cancel') : selected.title }}</h2>
            <template v-if="preview">
              <p>{{ t('products.sub_due') }} · {{ formatMoney(preview.amount, preview.currency, locale) }}</p>
              <p>
                {{ t('products.sub_effective') }} · {{ date(preview.at) }} ·
                {{ preview.target ? preview.target.title + ' · ' + price(preview.target) : t('products.sub_ends') }}
                <span v-if="preview.target && preview.target.interval !== 'free'">
                  · {{ t(`products.${preview.target.taxBehavior}`) }}</span
                >
              </p>
              <ul v-if="preview.target?.rights.length" class="list-disc ps-5">
                <li v-for="(benefit, index) in subscriptionBenefits(preview.target, locale)" :key="index">
                  {{ benefit }}
                </li>
              </ul>
            </template>
            <template v-else>
              <p>
                {{ price(selected)
                }}<span v-if="selected.interval !== 'free'"> · {{ t(`products.${selected.taxBehavior}`) }}</span>
              </p>
              <ul v-if="selected.rights.length" class="list-disc ps-5">
                <li v-for="(benefit, index) in subscriptionBenefits(selected, locale)" :key="index">{{ benefit }}</li>
              </ul>
              <p v-if="trial(selected)">
                {{
                  t('products.sub_conversion', {
                    days: trial(selected),
                    date: new Date(Date.now() + trial(selected) * 86400000).toLocaleDateString(locale)
                  })
                }}
                {{ t(selected.requireCard ? 'products.trialCard' : 'products.sub_noCard') }}
                {{ t('products.sub_trialCancel') }}
              </p>
              <p v-if="selected.interval !== 'free'">
                {{ t(selected.renew ? 'products.sub_automatic' : 'products.sub_once') }}
              </p>
            </template>
            <UFormField
              v-for="field in account.choices"
              :key="field.key"
              :name="'choices.' + field.key"
              :label="field.label"
              ><USelect v-model="state.choices[field.key]" :items="field.options"
            /></UFormField>
            <UFormField name="agreed"><UCheckbox v-model="state.agreed" :label="t('products.sub_agree')" /></UFormField>
            <div class="flex gap-2">
              <UButton variant="outline" color="neutral" @click="reset">{{ t('products.cancel') }}</UButton
              ><UButton type="submit" :loading="busy" :disabled="!state.agreed">{{
                t('products.sub_confirm')
              }}</UButton>
            </div>
          </UForm>
        </div>
        <h2 class="text-xl font-semibold">{{ t('products.sub_compare') }}</h2>
        <p v-if="!account.plans.length">{{ t('products.sub_empty') }}</p>
        <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <UCard v-for="p in account.plans" :key="p.version">
            <p class="text-sm text-muted">{{ p.family }}</p>
            <h3 class="font-semibold">{{ p.title }}</h3>
            <p class="my-3 text-xl">{{ price(p) }}</p>
            <p v-if="p.interval !== 'free'" class="text-sm text-muted">{{ t(`products.${p.taxBehavior}`) }}</p>
            <ul class="my-3 list-disc pl-5">
              <li v-for="(benefit, index) in subscriptionBenefits(p, locale)" :key="index">{{ benefit }}</li>
            </ul>
            <p v-if="trial(p) && !isChange(p)">{{ t('products.sub_trial', { days: trial(p) }) }}</p>
            <UButton v-if="selectable(p)" class="mt-3" :disabled="busy" @click="review(p)">{{
              t('products.sub_review')
            }}</UButton>
          </UCard>
        </div>
      </template>
    </div>
  </ProductsShell>
</template>
