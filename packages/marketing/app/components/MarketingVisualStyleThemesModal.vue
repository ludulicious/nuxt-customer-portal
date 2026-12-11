<script setup lang="ts">
import { visualStyleFieldBadgeColor } from '../../shared/badge-colors'
import {
  renderVisualStyleThemePreview,
  themeCategoryBadgeColor,
  visualStyleThemes,
  type ThemePreviewBrand,
  type VisualStyleTheme,
  type VisualStyleThemeCategory
} from '../../shared/visual-style-themes'
import type { Locale } from '../../shared/types'

const props = withDefaults(
  defineProps<{
    mode?: 'create' | 'apply'
    busy?: boolean
    busyThemeId?: string | null
  }>(),
  {
    mode: 'create',
    busy: false,
    busyThemeId: null
  }
)

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  add: [theme: VisualStyleTheme]
  customize: [theme: VisualStyleTheme]
  apply: [theme: VisualStyleTheme]
}>()

const { t, locale } = useI18n()
const language = computed<Locale>(() => (locale.value === 'nl' ? 'nl' : 'en'))

const portalRuntimeSettings = useState<{
  branding?: { portalName?: string; tagline?: string; logoLight?: string; markLight?: string }
  appearance?: { primaryLight?: string }
} | null>('portal-runtime-settings', () => null)

const brand = computed<ThemePreviewBrand>(() => {
  const branding = portalRuntimeSettings.value?.branding
  const appearance = portalRuntimeSettings.value?.appearance
  return {
    name: branding?.portalName || t('marketing.visualStyles.portalName'),
    tagline: branding?.tagline || '',
    logoUrl: branding?.logoLight || branding?.markLight || '',
    primaryColor: appearance?.primaryLight || '#5e3c6b'
  }
})

type CategoryFilter = 'all' | VisualStyleThemeCategory
const selectedCategory = ref<CategoryFilter>('all')
const previewTheme = shallowRef<VisualStyleTheme | null>(null)
const previewDevice = ref<'desktop' | 'mobile'>('desktop')

const categories: CategoryFilter[] = ['all', 'newsletter', 'download', 'personal', 'announcement', 'appointment']

const filteredThemes = computed(() =>
  selectedCategory.value === 'all'
    ? visualStyleThemes
    : visualStyleThemes.filter((theme) => theme.category === selectedCategory.value)
)

const previews = computed(() => {
  const map = new Map<string, string>()
  for (const theme of visualStyleThemes) {
    map.set(theme.id, renderVisualStyleThemePreview(theme, language.value, brand.value))
  }
  return map
})

function categoryLabel(category: CategoryFilter) {
  return t(`marketing.visualStyles.themes.categories.${category}`)
}

function fieldTypeIcon(type: 'text' | 'image' | 'color') {
  return type === 'image' ? 'i-lucide-image' : type === 'color' ? 'i-lucide-palette' : 'i-lucide-type'
}

function openPreview(theme: VisualStyleTheme) {
  previewTheme.value = theme
  previewDevice.value = 'desktop'
}

function handlePrimary(theme: VisualStyleTheme) {
  if (props.mode === 'apply') {
    emit('apply', theme)
    return
  }
  emit('add', theme)
}
</script>

<template>
  <UModal
    v-if="open"
    v-model:open="open"
    :title="previewTheme ? previewTheme.name[language] : t('marketing.visualStyles.themes.title')"
    :description="previewTheme ? previewTheme.description[language] : t('marketing.visualStyles.themes.subtitle')"
    :dismissible="!busy"
    :close="!busy"
    :ui="{ content: 'sm:max-w-5xl' }"
  >
    <template #body>
      <div v-if="previewTheme" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              type="button"
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-lucide-arrow-left"
              :disabled="busy"
              @click="previewTheme = null"
            >
              {{ t('marketing.visualStyles.themes.backToGallery') }}
            </UButton>
            <UBadge :color="themeCategoryBadgeColor(previewTheme.category)" variant="subtle">
              {{ categoryLabel(previewTheme.category) }}
            </UBadge>
            <UBadge color="primary" variant="subtle">
              {{ t('marketing.visualStyles.fieldCount', previewTheme.fields[language].length) }}
            </UBadge>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-md border border-default p-0.5">
              <UButton
                type="button"
                size="xs"
                :color="previewDevice === 'desktop' ? 'primary' : 'neutral'"
                :variant="previewDevice === 'desktop' ? 'soft' : 'ghost'"
                icon="i-lucide-monitor"
                @click="previewDevice = 'desktop'"
              >
                {{ t('marketing.studio.desktop') }}
              </UButton>
              <UButton
                type="button"
                size="xs"
                :color="previewDevice === 'mobile' ? 'primary' : 'neutral'"
                :variant="previewDevice === 'mobile' ? 'soft' : 'ghost'"
                icon="i-lucide-smartphone"
                @click="previewDevice = 'mobile'"
              >
                {{ t('marketing.studio.mobile') }}
              </UButton>
            </div>
            <UButton
              v-if="mode === 'create'"
              type="button"
              size="sm"
              color="neutral"
              variant="outline"
              icon="i-lucide-pencil"
              :disabled="busy"
              @click="emit('customize', previewTheme)"
            >
              {{ t('marketing.visualStyles.themes.customize') }}
            </UButton>
            <UButton
              type="button"
              size="sm"
              icon="i-lucide-sparkles"
              :loading="busy && busyThemeId === previewTheme.id"
              :disabled="busy"
              @click="handlePrimary(previewTheme)"
            >
              {{
                t(
                  mode === 'apply'
                    ? 'marketing.visualStyles.themes.useTheme'
                    : 'marketing.visualStyles.themes.addToStyles'
                )
              }}
            </UButton>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 rounded-lg border border-default bg-elevated/40 p-3">
          <span class="mr-1 text-xs font-medium text-muted">{{ t('marketing.visualStyles.fields') }}:</span>
          <UBadge
            v-for="field in previewTheme.fields[language]"
            :key="field.key"
            :color="visualStyleFieldBadgeColor(field.type)"
            variant="subtle"
            size="sm"
            :icon="fieldTypeIcon(field.type)"
          >
            {{ field.label }}
          </UBadge>
        </div>

        <div class="flex justify-center rounded-xl border border-default bg-muted/40 p-3">
          <iframe
            :title="previewTheme.name[language]"
            :srcdoc="previews.get(previewTheme.id)"
            sandbox=""
            class="h-[34rem] rounded-lg border border-default bg-white transition-all duration-200"
            :class="previewDevice === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'"
          />
        </div>
      </div>

      <div v-else class="space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-for="category in categories"
            :key="category"
            type="button"
            size="xs"
            :color="selectedCategory === category ? 'primary' : 'neutral'"
            :variant="selectedCategory === category ? 'soft' : 'outline'"
            @click="selectedCategory = category"
          >
            {{ categoryLabel(category) }}
          </UButton>
        </div>

        <div class="grid gap-4 md:grid-cols-2">
          <article
            v-for="theme in filteredThemes"
            :key="theme.id"
            class="flex flex-col overflow-hidden rounded-xl border border-default bg-default transition hover:border-primary/50"
          >
            <button
              type="button"
              class="group relative h-64 w-full cursor-pointer overflow-hidden border-b border-default bg-muted/30 text-left focus-visible:outline-2 focus-visible:outline-primary"
              :aria-label="t('marketing.visualStyles.themes.previewTheme', { name: theme.name[language] })"
              @click="openPreview(theme)"
            >
              <iframe
                :title="theme.name[language]"
                :srcdoc="previews.get(theme.id)"
                sandbox=""
                tabindex="-1"
                class="pointer-events-none h-[156.25%] w-[156.25%] origin-top-left scale-[0.64] border-0 bg-white"
              />
              <div
                class="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/15 to-transparent"
              />
              <span
                class="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-md bg-default/95 px-2.5 py-1 text-xs font-medium text-default shadow-xs ring-1 ring-default transition group-hover:bg-primary group-hover:text-inverted group-hover:ring-primary"
              >
                <UIcon name="i-lucide-eye" class="size-3.5" aria-hidden="true" />
                {{ t('marketing.visualStyles.themes.preview') }}
              </span>
            </button>

            <div class="flex flex-1 flex-col gap-3 p-4">
              <div class="space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="font-semibold">{{ theme.name[language] }}</h3>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <UBadge :color="themeCategoryBadgeColor(theme.category)" variant="subtle" size="sm">
                      {{ categoryLabel(theme.category) }}
                    </UBadge>
                    <UBadge color="primary" variant="subtle" size="sm">
                      {{ t('marketing.visualStyles.fieldCount', theme.fields[language].length) }}
                    </UBadge>
                  </div>
                </div>
                <p class="text-sm text-muted">{{ theme.description[language] }}</p>
              </div>

              <div class="mt-auto flex flex-wrap items-center justify-end gap-2 pt-1">
                <UButton
                  v-if="mode === 'create'"
                  type="button"
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-pencil"
                  :disabled="busy"
                  @click="emit('customize', theme)"
                >
                  {{ t('marketing.visualStyles.themes.customize') }}
                </UButton>
                <UButton
                  type="button"
                  size="xs"
                  icon="i-lucide-plus"
                  :loading="busy && busyThemeId === theme.id"
                  :disabled="busy"
                  @click="handlePrimary(theme)"
                >
                  {{
                    t(
                      mode === 'apply'
                        ? 'marketing.visualStyles.themes.useTheme'
                        : 'marketing.visualStyles.themes.addToStyles'
                    )
                  }}
                </UButton>
              </div>
            </div>
          </article>
        </div>
      </div>
    </template>
  </UModal>
</template>
