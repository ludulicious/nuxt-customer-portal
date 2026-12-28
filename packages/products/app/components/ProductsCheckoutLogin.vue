<script setup lang="ts">
defineProps<{ disabled?: boolean }>()
const signInOpen = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ success: [] }>()
const { t } = useI18n()
const route = useRoute()
</script>

<template>
  <div>
    <button v-if="!signInOpen" type="button" class="sign-in-toggle" :disabled="disabled" @click="signInOpen = true">
      <span>{{ t('products.optionalLogin') }}</span>
      <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
    </button>
    <div v-else class="sign-in-body">
      <UButton
        type="button"
        variant="link"
        color="neutral"
        icon="i-lucide-arrow-left"
        class="my-3 px-0 cursor-pointer"
        @click="signInOpen = false"
      >
        {{ t('products.backToCheckout') }}
      </UButton>
      <AuthenticationSignInForm
        :redirect-to="route.fullPath"
        embedded
        :redirect-on-success="false"
        @success="emit('success')"
      />
    </div>
  </div>
</template>
