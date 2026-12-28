<script setup lang="ts">
import { z } from 'zod'
import { authClient, type AuthSessionResponse } from '@nuxt-customer-portal/core/app/utils/auth-client'
import { subscriptionBillingSchema, type CheckoutBilling } from '../../shared/validation'

const props = defineProps<{ productId: string; version: string; family: string }>()
const { t, locale } = useI18n()
const user = useUserStore()
const { portalAuth } = useRuntimeConfig().public
const clients = useClientConfiguration()
const types = computed(() => clients.value.allowedTypes ?? ['organization'])
const customer = user.currentUser
const state = reactive({
  billing: {
    type: types.value.includes('person') ? 'person' : 'organization',
    firstName: customer?.firstName || '',
    lastName: customer?.lastName || '',
    name: customer?.name || '',
    email: customer?.email || '',
    address: '',
    country: '',
    company: '',
    registrationNumber: '',
    vatNumber: ''
  } as CheckoutBilling,
  password: ''
})
const code = reactive({ otp: '' })
const verifying = ref(false)
const busy = defineModel<boolean>('busy', { required: true })
const error = ref('')
const cooldown = ref(0)
const resent = ref(false)
let timer: ReturnType<typeof setInterval>
function waitForResend() {
  clearInterval(timer)
  cooldown.value = 60
  timer = setInterval(() => {
    if (--cooldown.value <= 0) {
      clearInterval(timer)
    }
  }, 1000)
}
onBeforeUnmount(() => {
  clearInterval(timer)
  state.password = ''
  code.otp = ''
})
const schema = useProductFormSchema(
  () =>
    z.object({
      billing: subscriptionBillingSchema,
      password: user.isAuthenticated ? z.string() : z.string().min(8).max(128)
    }),
  (issue) =>
    issue.path[0] === 'password' && issue.code === 'too_small' ? t('signup.validation.passwordMinLength') : undefined
)
const verificationSchema = computed(() => z.object({ otp: z.string().regex(/^\d{6}$/, t('verify.invalidCodeLength')) }))

async function completeProfile() {
  try {
    const { organizationId } = await $fetch<{ organizationId: string }, string>(
      '/api/store/checkout/subscription-client',
      {
        method: 'POST',
        body: {
          productId: props.productId,
          family: props.family,
          version: props.version,
          locale: locale.value,
          billing: state.billing
        }
      }
    )
    await user.setActiveOrganizationId(organizationId)
    await user.refreshOrganizations()
  } catch (cause) {
    const response = cause as { statusCode?: number; data?: { data?: { code?: string } } }
    const reason = response.data?.data?.code
    error.value = t(
      reason === 'pendingInvitation'
        ? 'products.checkoutInvitation'
        : response.statusCode === 409 && !reason
          ? 'products.sub_stale'
          : 'products.checkoutProfileError'
    )
    const session = await authClient.getSession()
    await user.setSession(session.data as unknown as AuthSessionResponse | null)
    await user.refreshOrganizations()
  }
}

async function register() {
  if (busy.value) {
    return
  }
  busy.value = true
  error.value = ''
  try {
    if (user.isAuthenticated) {
      await completeProfile()
      return
    }
    const { name, email, firstName, lastName } = subscriptionBillingSchema.parse(state.billing)
    state.billing.email = email
    const result = await authClient.signUp.email({ name, firstName, lastName, email, password: state.password })
    if (result.error) {
      error.value = t(result.error.status === 429 ? 'products.checkoutTryLater' : 'products.checkoutSignupError')
      return
    }
    verifying.value = true
    waitForResend()
  } catch {
    error.value = t('products.checkoutSignupError')
  } finally {
    busy.value = false
  }
}

async function verify() {
  if (busy.value) {
    return
  }
  busy.value = true
  error.value = ''
  resent.value = false
  const email = state.billing.email
  try {
    const result = await authClient.emailOtp.verifyEmail({ email, otp: code.otp })
    if (result.error) {
      error.value = t(result.error.status === 429 ? 'products.checkoutTryLater' : 'verify.invalidCode')
      return
    }
    code.otp = ''
    const password = state.password
    state.password = ''
    verifying.value = false
    const login = await authClient.signIn.email({ email, password }).catch(() => null)
    if (!login || login.error) {
      error.value = t(login?.error?.status === 429 ? 'products.checkoutTryLater' : 'products.checkoutSignInAgain')
      return
    }
    await completeProfile()
  } catch {
    error.value = t('verify.error')
  } finally {
    busy.value = false
  }
}

function editEmail() {
  verifying.value = false
  code.otp = ''
  error.value = ''
  resent.value = false
  clearInterval(timer)
}

async function resend() {
  if (busy.value || cooldown.value) {
    return
  }
  busy.value = true
  error.value = ''
  try {
    const result = await authClient.emailOtp.sendVerificationOtp({
      email: state.billing.email,
      type: 'email-verification'
    })
    if (result.error) {
      error.value = t(result.error.status === 429 ? 'products.checkoutTryLater' : 'verify.resendError')
      return
    }
    resent.value = true
    waitForResend()
  } catch {
    error.value = t('verify.resendError')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="billing-form">
    <UForm
      v-if="verifying"
      :state="code"
      :schema="verificationSchema"
      novalidate
      class="grid gap-4"
      :disabled="busy"
      @submit="verify"
    >
      <h3>{{ t('verify.title') }}</h3>
      <p>{{ t('verify.subtitle', { email: state.billing.email }) }}</p>
      <UFormField name="otp" :label="t('verify.enterCode')" required>
        <UInput
          v-model="code.otp"
          autocomplete="one-time-code"
          inputmode="numeric"
          :maxlength="6"
          class="w-full"
          autofocus
        />
      </UFormField>
      <UButton type="submit" block size="xl" :loading="busy">{{ t('products.checkoutVerify') }}</UButton>
      <UButton type="button" variant="link" :disabled="!!cooldown || busy" @click="resend">
        {{ cooldown ? t('verify.resendIn', { seconds: cooldown }) : t('verify.resendCode') }}
      </UButton>
      <UButton type="button" variant="link" @click="editEmail">{{ t('products.checkoutEditEmail') }}</UButton>
      <p v-if="resent" role="status">{{ t('verify.codeSent') }}</p>
      <p class="text-sm">{{ t('products.checkoutExisting') }}</p>
    </UForm>
    <UForm
      v-else
      :validate-on-input-delay="0"
      :state="state"
      :schema="schema"
      novalidate
      class="grid gap-5"
      :disabled="busy"
      @submit="register"
    >
      <h3>{{ t('products.billingDetails') }}</h3>
      <p v-if="!user.isAuthenticated" class="text-sm">{{ t('products.checkoutAccount') }}</p>
      <ProductsCheckoutBillingFields
        v-model="state.billing"
        registration
        :email-locked="user.isAuthenticated"
        :can-buy-as-business="types.length > 1"
      />
      <template v-if="!user.isAuthenticated">
        <UFormField name="password" :label="t('signup.fields.password')" required>
          <UInput v-model="state.password" autocomplete="new-password" type="password" class="w-full" />
        </UFormField>
        <p class="text-sm">
          {{ t('signup.footer') }}
          <ULink :to="portalAuth.termsUrl" target="_blank" class="underline">{{ t('signup.termsLink') }}</ULink
          >.
        </p>
      </template>
      <UButton type="submit" size="xl" block :loading="busy">{{
        t(user.isAuthenticated ? 'products.checkoutSave' : 'signup.submitButton')
      }}</UButton>
    </UForm>
    <UAlert v-if="error" color="error" :title="error" />
  </div>
</template>
