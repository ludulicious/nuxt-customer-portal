<script setup lang="ts">
const settings = useState<{ branding?: { portalName?: string; logoLight?: string; logoDark?: string } } | null>(
  'portal-runtime-settings',
  () => null
)
const color = useColorMode()
const brand = computed(() => settings.value?.branding)
const logo = computed(() =>
  color.value === 'dark'
    ? brand.value?.logoDark || brand.value?.logoLight
    : brand.value?.logoLight || brand.value?.logoDark
)
</script>

<template>
  <img v-if="logo" :src="logo" :alt="brand?.portalName || ''" class="mx-auto h-11 max-w-48 object-contain" />
  <p v-else-if="brand?.portalName" class="text-center font-serif text-lg font-semibold">{{ brand.portalName }}</p>
</template>
