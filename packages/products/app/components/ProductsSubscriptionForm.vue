<script setup lang="ts">
import { adminActions, adminCommand, type AdminOverview, type AdminRow } from '../../shared/subscription-admin'
import { formatMoney } from '../../shared/money'
import type { z } from 'zod'

const props = defineProps<{ row?: AdminRow; overview: AdminOverview }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t, locale } = useI18n()
const api = useSubscriptions()
const busy = ref(false),
  failure = ref('')
const root = ref<HTMLElement>()
const actions = computed(() => adminActions(props.row?.data))
const state = reactive<z.infer<typeof adminCommand>>({
  action: actions.value[0]!,
  organizationId: props.row?.organizationId || '',
  family: props.row?.family || '',
  version: '',
  productId: '',
  reason: '',
  amount: null,
  days: 7,
  rights: props.row?.data.terms.rights.join(', ') || '',
  revision: props.row?.revision || 0
})
const plans = computed(() =>
  props.overview.plans
    .filter((p) => !props.row || p.family === props.row.family)
    .map((p) => ({
      label:
        p.title +
        ' · ' +
        formatMoney(p.amount, p.currency, locale.value) +
        ' / ' +
        t(`products.${p.interval === 'free' ? 'sub_free' : p.interval}`),
      value: p.version
    }))
)
const selectedPlan = computed(() => props.overview.plans.find((p) => p.version === state.version))
watch(
  () => [state.organizationId, state.action, state.version],
  () => {
    failure.value = ''
  }
)
watch([selectedPlan, () => state.action], ([plan, action]) => {
  if (action === 'rights') {
    state.rights = props.row?.data.terms.rights.join(', ') || ''
  } else if (plan && action === 'assign') {
    state.family = plan.family
    state.productId = plan.productId
    state.rights = plan.rights.join(', ')
    state.amount = null
  }
})
const schema = useProductFormSchema(
  adminCommand.refine((v) => v.action !== 'assign' || !!v.version, { path: ['version'] }),
  () => t('products.sub_required')
)
onMounted(() => {
  root.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  root.value?.querySelector<HTMLElement>('input:not(:disabled),button[role=combobox]')?.focus({ preventScroll: true })
})
async function submit() {
  failure.value = ''
  busy.value = true
  try {
    await api.administer(state)
    emit('saved')
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } })?.data?.data?.code
    failure.value = code === 'subscriptionExists' ? 'products.sub_duplicate' : 'products.sub_failed'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div ref="root" class="scroll-mt-24 rounded-lg border border-default p-4" @keydown.esc="emit('close')">
    <UForm :schema="schema" :state="state" novalidate class="grid gap-4 sm:grid-cols-2" @submit="submit">
      <UFormField name="organizationId" :label="t('products.sub_organization')"
        ><USelectMenu
          v-model="state.organizationId"
          :disabled="!!row"
          value-key="value"
          :items="overview.organizations"
          class="w-full"
      /></UFormField>
      <UFormField name="action" :label="t('products.sub_action')"
        ><USelect
          v-model="state.action"
          :items="actions.map((value) => ({ value, label: t(`products.sub_${value}`) }))"
          class="w-full"
      /></UFormField>
      <template v-if="state.action === 'assign'">
        <UFormField
          name="version"
          :label="t('products.subscription')"
          :help="
            t(
              row?.data.billing
                ? 'products.sub_nextPeriod'
                : selectedPlan?.interval === 'free'
                  ? 'products.sub_freeHelp'
                  : 'products.sub_paidHelp'
            )
          "
          ><USelect v-model="state.version" :items="plans" class="w-full"
        /></UFormField>
        <UFormField
          v-if="selectedPlan && selectedPlan.interval !== 'free'"
          name="amount"
          :label="t('products.sub_amount')"
          ><UInputNumber
            :model-value="state.amount ?? undefined"
            :min="1"
            @update:model-value="state.amount = Number.isFinite($event) ? Number($event) : null"
        /></UFormField>
      </template>
      <UFormField v-if="state.action === 'extend'" name="days" :label="t('products.sub_days')"
        ><UInputNumber v-model="state.days" :min="1" :max="365"
      /></UFormField>
      <UFormField v-if="['assign', 'rights'].includes(state.action)" name="rights" :label="t('products.planRights')"
        ><UTextarea v-model="state.rights" class="w-full"
      /></UFormField>
      <UFormField name="reason" :label="t('products.sub_reason')" required
        ><UInput v-model="state.reason" class="w-full"
      /></UFormField>
      <UAlert v-if="failure" color="error" :title="t(failure)" role="alert" />
      <div class="flex justify-end gap-2 sm:col-span-2">
        <UButton color="neutral" variant="outline" @click="emit('close')">{{ t('products.cancel') }}</UButton
        ><UButton
          type="submit"
          :disabled="!state.reason.trim() || !state.organizationId || (state.action === 'assign' && !state.version)"
          :loading="busy"
          >{{ t('products.save') }}</UButton
        >
      </div>
    </UForm>
  </div>
</template>
