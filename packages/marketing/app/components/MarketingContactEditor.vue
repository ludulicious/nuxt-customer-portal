<script setup lang="ts">
import { z } from 'zod'
import { contactStatusBadgeColor } from '../../shared/badge-colors'
import type { Contact, MarketingOptions } from '../../shared/types'
import { idSchema } from '../../shared/validation'

const props = defineProps<{ contact: Contact; options: MarketingOptions; busy: boolean }>()
const emit = defineEmits<{
  cancel: []
  save: [input: { segments: { add: string[]; remove: string[] }; removeOptIn: boolean }]
}>()
const { t } = useI18n()
const originalSegments = props.contact.segments
const edit = reactive({ segmentIds: [...props.contact.segments], removeOptIn: false })
const editForm = z.object({ segmentIds: z.array(idSchema), removeOptIn: z.boolean() })
const segmentOptions = computed(() => props.options.segments)
const segmentLabels = computed(() => segmentOptions.value.filter(({ id }) => edit.segmentIds.includes(id)))
const segmentChanges = computed(() => ({
  add: edit.segmentIds.filter((id) => !originalSegments.includes(id)),
  remove: originalSegments.filter((id) => !edit.segmentIds.includes(id))
}))
const mayRemoveOptIn = computed(
  () => ['confirmed', 'pending'].includes(props.contact.status) || props.contact.pendingInvitations.length > 0
)
const purposes = computed(() => props.options.purposes)
const confirmedTopics = computed(() => purposes.value.filter(({ id }) => props.contact.purposes.includes(id)))
function save({ removeOptIn }: z.infer<typeof editForm>) {
  emit('save', { segments: segmentChanges.value, removeOptIn })
}
</script>

<template>
  <UCard>
    <UForm :schema="editForm" :state="edit" novalidate class="space-y-4" @submit="save($event.data)">
      <UFormField
        v-if="segmentOptions.length"
        name="segmentIds"
        :label="t('marketing.contactActions.segmentMembership')"
      >
        <USelectMenu
          v-model="edit.segmentIds"
          :items="segmentOptions"
          value-key="id"
          label-key="name"
          multiple
          :disabled="busy"
          :aria-label="t('marketing.contactActions.segmentMembership')"
          :placeholder="t('marketing.contactActions.chooseSegments')"
          class="w-full"
        >
          <template v-if="segmentLabels.length" #default>
            <span class="flex min-w-0 flex-wrap gap-1">
              <MarketingColorBadge
                v-for="segment in segmentLabels"
                :key="segment.id"
                :label="segment.name"
                :color="segment.color"
                fallback="info"
              />
            </span>
          </template>
        </USelectMenu>
      </UFormField>
      <p v-else class="text-sm text-muted">{{ t('marketing.contactActions.noSegments') }}</p>
      <section class="space-y-3 border-t border-default pt-4">
        <h3 class="text-sm font-medium">{{ t('marketing.contactFilters.optIn') }}</h3>
        <div class="flex flex-wrap gap-2">
          <UBadge :color="contactStatusBadgeColor(contact.status)" variant="subtle">{{
            t(`marketing.status.${contact.status}`)
          }}</UBadge>
          <MarketingColorBadge
            v-for="topic in confirmedTopics"
            :key="topic.id"
            :label="topic.name"
            :color="topic.color"
            fallback="primary"
            variant="outline"
          />
        </div>
        <UFormField v-if="mayRemoveOptIn" name="removeOptIn">
          <UCheckbox
            v-model="edit.removeOptIn"
            :label="t('marketing.contactActions.removeOptIn')"
            :description="t('marketing.contactActions.removeOptInHelp')"
            :disabled="busy"
          />
        </UFormField>
      </section>
      <div class="flex justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="busy" @click="emit('cancel')">{{
          t('marketing.cancel')
        }}</UButton>
        <UButton
          type="submit"
          :loading="busy"
          :disabled="!(segmentChanges.add.length || segmentChanges.remove.length || edit.removeOptIn)"
        >
          {{ t('marketing.save') }}
        </UButton>
      </div>
    </UForm>
  </UCard>
</template>
