<script setup lang="ts">
import type { AppointmentDetails, HoldResult } from '../composables/usePlanning'
import type { Slot } from '../../shared/types'
import { formatMoney } from '@nuxt-customer-portal/products/shared/money'

const props = withDefaults(defineProps<{ id: string; timezone?: string; showSummary?: boolean }>(), {
  showSummary: true
})
const emit = defineEmits<{ changed: [appointment: AppointmentDetails] }>()
const toast = useToast()
const { appointmentRange } = usePlanningTimeDisplay()
const api = usePlanning(),
  { t, locale } = useI18n(),
  item = ref<AppointmentDetails>(),
  error = ref(''),
  busy = ref(false),
  changeOpen = ref(false),
  cancelOpen = ref(false)
const pendingChange = ref<{ slot: Slot; timezone: string }>()
function openChange() {
  pendingChange.value = undefined
  error.value = ''
  changeOpen.value = true
}
async function load() {
  try {
    item.value = await api.appointment(props.id)
  } catch {
    error.value = t('planning.loadError')
  }
}
await load()
async function reserved(hold: HoldResult) {
  await navigateTo({
    path: `/store/${encodeURIComponent(item.value!.productSlug)}`,
    query: { appointmentId: item.value!.id, holdToken: hold.holdToken, currency: hold.currency, locale: locale.value }
  })
}
async function abandonChange() {
  busy.value = true
  try {
    await api.abandonChange(item.value!.id)
    await load()
    emit('changed', item.value!)
  } catch {
    error.value = t('planning.actionError')
  } finally {
    busy.value = false
  }
}
function selected(slot: Slot, timezone: string) {
  pendingChange.value = { slot, timezone }
  error.value = ''
}
async function confirmChange() {
  if (busy.value || !pendingChange.value || !item.value) {
    return
  }
  const { slot, timezone } = pendingChange.value
  busy.value = true
  error.value = ''
  try {
    await api.staffReschedule(item.value!.id, {
      providerUserId: slot.providerUserId,
      start: slot.start,
      customerTimezone: timezone,
      revision: item.value!.revision
    })
    changeOpen.value = false
    await load()
    emit('changed', item.value!)
    toast.add({ title: t('planning.appointmentChanged'), color: 'success' })
  } catch {
    error.value = t('planning.actionError')
  } finally {
    busy.value = false
  }
}
async function cancel() {
  busy.value = true
  try {
    await api.cancel(item.value!.id)
    cancelOpen.value = false
    await load()
    emit('changed', item.value!)
  } catch {
    error.value = t('planning.actionError')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <div class="space-y-5">
      <UAlert v-if="error" variant="outline" color="error" :title="error" /><template v-if="item">
        <template v-if="showSummary">
          <h1 class="text-2xl font-bold">{{ item.title }}</h1>
          <p>
            {{ appointmentRange(item.start, item.end, timezone || item.customerTimezone) }}
          </p>
          <p>{{ item.providerName }} · {{ t(`planning.${item.status}`) }}</p>
        </template>
        <UButton
          v-if="showSummary && item.status === 'confirmed' && item.meetingUrl"
          :to="item.meetingUrl"
          target="_blank"
          >{{ t(item.meetingProvider === 'zoom' ? 'planning.joinZoom' : 'planning.joinMeeting') }}</UButton
        >
        <UAlert v-if="item.pendingChangeExpiresAt" variant="outline" :title="t('planning.pendingChange')" />
        <UButton
          v-if="item.pendingChangeExpiresAt && item.canManage"
          variant="outline"
          :loading="busy"
          @click="abandonChange"
          >{{ t('planning.abandonChange') }}</UButton
        >
        <div
          v-if="item.canReschedule || item.canCancel || !item.staff"
          class="space-y-3 rounded-lg border border-default bg-muted/20 p-4"
        >
          <div v-if="item.canReschedule || item.canCancel" class="flex flex-wrap gap-3">
            <UButton v-if="item.canReschedule" icon="i-lucide-calendar-sync" variant="outline" @click="openChange">{{
              t('planning.reschedule')
            }}</UButton
            ><UButton
              v-if="item.canCancel"
              icon="i-lucide-calendar-x-2"
              color="error"
              variant="soft"
              @click="cancelOpen = true"
              >{{ t('planning.cancelAppointmentAction') }}</UButton
            >
          </div>
          <p v-if="!item.staff" class="text-sm text-muted">
            {{ t('planning.changesUsed', { used: item.changes, free: item.freeChanges }, item.changes) }}
          </p>
        </div>
      </template>
      <UModal v-if="changeOpen" v-model:open="changeOpen" :title="t('planning.reschedule')" :dismissible="!busy"
        ><template #body
          ><UAlert v-if="error" class="mb-4" variant="outline" color="error" :title="error" />
          <p v-if="item" class="mb-4">
            {{
              item.staff
                ? t('planning.staffChangeNotice')
                : item.changeFee
                  ? t('planning.changeCosts', { amount: formatMoney(item.changeFee, item.currency, locale) })
                  : t('planning.freeChange')
            }}
          </p>
          <div v-if="pendingChange" class="space-y-4">
            <p>{{ t('planning.confirmChangePrompt') }}</p>
            <p class="font-semibold">
              {{ appointmentRange(pendingChange.slot.start, pendingChange.slot.end, pendingChange.timezone) }}
            </p>
            <p>{{ pendingChange.slot.providerName }} · {{ pendingChange.timezone }}</p>
            <div class="flex flex-wrap gap-3">
              <UButton variant="outline" :disabled="busy" @click="pendingChange = undefined">{{
                t('planning.back')
              }}</UButton>
              <UButton :loading="busy" :disabled="busy" @click="confirmChange">{{
                t('planning.confirmChange')
              }}</UButton>
            </div>
          </div>
          <PlanningSlotPicker
            v-else-if="item"
            :product-id="item.productId"
            :currency="item.currency"
            :locale="locale === 'nl' ? 'nl' : 'en'"
            :replaces-id="item.id"
            :select-only="item.staff"
            @selected="selected"
            @reserved="reserved" /></template
      ></UModal>
      <UModal v-if="cancelOpen" v-model:open="cancelOpen" :title="t('planning.cancel')"
        ><template #body
          ><p v-if="item">
            {{ t('planning.cancelConfirm', { amount: formatMoney(item.refundAmount, item.currency, locale) }) }}
          </p>
          <UButton class="mt-4" color="error" :loading="busy" @click="cancel">{{
            t('planning.confirmCancellation')
          }}</UButton></template
        ></UModal
      >
    </div>
  </div>
</template>
