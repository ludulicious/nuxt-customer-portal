import { z } from 'zod'
import type { Terms } from '../../shared/agreement'
import type { SubscriptionAccount, AccountPlan, ChangePreview } from '../../shared/subscription-account'
import { trialLength } from '../../shared/subscription-trial'
import { formatMoney } from '../../shared/money'

export function useSubscriptionReview({ enabled = true, readOffer = true } = {}) {
  const { activeOrganizationId, activeOrganizationRole, activeOrganizationType } = usePortalSession()
  const { t, locale } = useI18n()
  const api = useSubscriptions()
  const route = useRoute()
  const { plan, version } = readOffer ? route.query : {}

  const account = shallowRef<SubscriptionAccount>()
  const error = ref(''),
    busy = ref(false),
    saved = ref(false)
  const selected = shallowRef<Terms>(),
    preview = shallowRef<ChangePreview>()
  const cancelling = ref(false)
  const state = reactive({ choices: {} as Record<string, string>, agreed: false })
  const confirmation = ref<HTMLElement>()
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
  const newPlans = computed(() =>
    (account.value?.plans ?? []).filter((p) => {
      const s = current(p)
      return !s || ['cancelled', 'expired'].includes(s.data.status)
    })
  )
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
    if (!allowed.value || !enabled) {
      return
    }
    try {
      const result = await api.account(locale.value, String(plan || ''))
      if (seq !== sequence) {
        return
      }
      if (result.organizationId !== activeOrganizationId.value) {
        error.value = t('products.loadFailed')
        return
      }
      account.value = result
      if (plan && !saved.value) {
        const choice = result.plans.find((p) => p.productId === plan && p.version === version)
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
    agreed: state.agreed,
    total: account.value?.prices?.[p.version]?.total,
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
      const result =
        cancel || isChange(plan) ? await api.change({ ...payload(plan), cancel, confirm: false }) : undefined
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
  async function execute(method?: AccountPlan, abandon = false) {
    const plan = method?.data.terms || selected.value
    if (!plan || busy.value || account.value?.organizationId !== activeOrganizationId.value) {
      return
    }
    busy.value = true
    const seq = sequence
    error.value = ''
    try {
      const body = { ...payload(plan), abandon }
      if (!method && preview.value) {
        const { date, amount, target } = preview.value
        const result = await api.change({
          ...body,
          date,
          amount,
          targetVersion: target?.version || '',
          cancel: cancelling.value,
          confirm: true
        })
        if (result.url && seq === sequence) {
          return await navigateTo(result.url, { external: true })
        }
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
  return {
    account,
    newPlans,
    allowed,
    busy,
    cancelling,
    confirmation,
    date,
    error,
    execute,
    isChange,
    preview,
    price,
    refresh,
    reset,
    review,
    saved,
    schema,
    selectable,
    selected,
    state,
    trial
  }
}
