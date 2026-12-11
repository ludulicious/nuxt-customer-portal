<script setup lang="ts">
import { marketingImagePreviewUrl } from '../../shared/visual-styles'

const id = defineModel<string | null | undefined>()
const props = defineProps<{ label: string; fallback?: string | null }>()
const { t } = useI18n()
const pending = ref(false),
  failure = ref(false)
const source = computed(() => (id.value === undefined ? props.fallback : id.value))
const previewSrc = computed(() => marketingImagePreviewUrl(source.value))
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    return
  }
  pending.value = true
  failure.value = false
  try {
    if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      throw Error()
    }
    const img = await createImageBitmap(file)
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 1000 / img.width, 1000 / img.height)
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    const image = canvas.toDataURL('image/jpeg', 0.78)
    const art = await $fetch<{ id: string }, string>('/api/marketing/admin/artwork', {
      method: 'POST',
      body: { name: file.name, image }
    })
    id.value = art.id
  } catch {
    failure.value = true
  } finally {
    pending.value = false
    input.value = ''
  }
}
</script>

<template>
  <div class="space-y-2">
    <img v-if="previewSrc" :src="previewSrc" alt="" class="h-16 max-w-32 rounded object-cover" />
    <label
      class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-default px-3 py-1.5 text-sm focus-within:ring-2"
      ><UIcon name="i-lucide-image-plus" />{{ pending ? t('marketing.letters.uploading') : label
      }}<input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        class="sr-only"
        :disabled="pending"
        @change="upload"
    /></label>
    <UButton
      v-if="source"
      type="button"
      variant="ghost"
      color="neutral"
      size="sm"
      :aria-label="t('marketing.letters.removeImage')"
      icon="i-lucide-x"
      @click="id = null"
    />
    <p v-if="failure" role="alert" class="text-sm text-error">{{ t('marketing.letters.imageError') }}</p>
  </div>
</template>
