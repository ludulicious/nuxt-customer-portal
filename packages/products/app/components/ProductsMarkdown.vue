<script setup lang="ts">
import type { MarkdownStyle } from '../../shared/markdown-style'

defineProps<{ html: string; theme?: MarkdownStyle }>()
</script>

<template>
  <PortalMarkdownView :html="html" :theme="theme" />
</template>
