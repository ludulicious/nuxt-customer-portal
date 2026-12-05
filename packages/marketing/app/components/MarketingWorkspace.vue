<script setup lang="ts">
defineProps<{ title: string; back?: string; backLabel?: string; description?: string }>()
const { t } = useI18n()
</script>

<template>
  <main class="mk-space">
    <div class="mk-wrap">
      <nav v-if="back" class="mk-crumb">
        <NuxtLink :to="back"
          ><UIcon name="i-lucide-arrow-left" /> {{ backLabel || t('marketing.studio.overview') }}</NuxtLink
        >
      </nav>
      <header class="mk-header">
        <div>
          <h1>{{ title }}</h1>
          <p v-if="description">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="mk-actions"><slot name="actions" /></div>
      </header>
      <slot />
    </div>
  </main>
</template>

<style>
.mk-space {
  height: 100%;
  overflow: auto;
  background: var(--ui-bg);
  color: var(--ui-text);
}
.mk-wrap {
  max-width: 84rem;
  margin: auto;
  padding: clamp(1.05rem, 3.8vw, 3.5rem);
}
.mk-header,
.mk-bar,
.mk-row,
.mk-actions,
.mk-crumb a {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.mk-header,
.mk-bar,
.mk-row {
  justify-content: space-between;
}
.mk-header {
  align-items: flex-start;
  margin-bottom: 1.75rem;
  flex-wrap: wrap;
}
.mk-header h1,
.mk-space h2,
.mk-paper strong,
.mk-hero h2 {
  font-family: Georgia, 'Times New Roman', serif;
  color: var(--ui-text-highlighted);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 1.15;
}
.mk-header h1 {
  font-size: clamp(2rem, 4vw, 3.05rem);
}
.mk-space h2 {
  font-size: clamp(1.4rem, 2.4vw, 2rem);
}
.mk-header p,
.mk-note,
.mk-crumb {
  color: var(--ui-text-muted);
  font-size: 0.875rem;
  line-height: 1.6;
}
.mk-header p {
  margin-top: 0.55rem;
}
.mk-crumb {
  margin-bottom: 1.5rem;
}
.mk-crumb a {
  width: fit-content;
}
.mk-hero {
  position: relative;
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  overflow: hidden;
  border-radius: 1rem;
  background: color-mix(in srgb, var(--ui-primary) 11%, var(--ui-bg));
  margin-bottom: 2.5rem;
}
.mk-hero-copy {
  padding: clamp(1.5rem, 3vw, 3rem);
  display: grid;
  justify-items: start;
  gap: 1rem;
  align-content: center;
}
.mk-hero h2 {
  font-size: clamp(1.85rem, 3vw, 2.65rem);
  overflow-wrap: anywhere;
}
.mk-art {
  position: relative;
  overflow: hidden;
  min-height: 14rem;
  background: color-mix(in srgb, var(--ui-primary) 16%, var(--ui-bg));
}
.mk-paper {
  position: absolute;
  inset: 1.5rem 12% -3rem;
  transform: rotate(5deg);
  background: var(--ui-bg);
  padding: 1.6rem;
  box-shadow: 0.8rem 0.8rem 0 color-mix(in srgb, var(--ui-primary) 11%, transparent);
  border-radius: 0.4rem;
}
.mk-paper strong {
  display: block;
  font-size: 1.55rem;
  padding: 1rem 0;
}
.mk-paper i {
  display: block;
  width: 75%;
  height: 4px;
  background: var(--ui-border);
  margin: 0.65rem 0;
}
.mk-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: clamp(1.5rem, 3vw, 3rem);
}
.mk-bar {
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
.mk-row {
  border-top: 1px solid var(--ui-border);
  padding: 1rem 0.25rem;
  overflow-wrap: anywhere;
}
a.mk-row:hover,
.mk-tile:hover {
  color: var(--ui-primary);
}
.mk-row-main {
  flex: 1;
  min-width: 0;
}
.mk-row-main strong {
  display: block;
}
.mk-box,
.mk-tile {
  border: 1px solid var(--ui-border);
  border-radius: 0.85rem;
  padding: clamp(1.1rem, 2vw, 1.6rem);
  background: var(--ui-bg);
}
.mk-tile {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}
.mk-tile p {
  margin-top: 0.35rem;
}
.mk-icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 0.65rem;
  padding: 0.7rem;
  background: color-mix(in srgb, var(--ui-primary) 10%, var(--ui-bg));
  color: var(--ui-primary);
}
.mk-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: 1rem;
}
.mk-soft {
  background: color-mix(in srgb, var(--ui-success) 6%, var(--ui-bg));
}
@media (max-width: 780px) {
  .mk-grid {
    grid-template-columns: 1fr;
  }
  .mk-art {
    display: none;
  }
  .mk-hero {
    grid-template-columns: 1fr;
  }
  .mk-actions {
    flex-wrap: wrap;
  }
}
</style>
