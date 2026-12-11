<script setup lang="ts">
defineProps<{
  title: string
  back?: string
  backLabel?: string
  description?: string
}>()
const { t } = useI18n()
</script>

<template>
  <main class="lm-space">
    <div class="lm-wrap">
      <nav v-if="back" class="lm-crumb">
        <NuxtLink :to="back">
          <UIcon name="i-lucide-arrow-left" />
          {{ backLabel || t('luduManagement.menu.overview') }}
        </NuxtLink>
      </nav>
      <header class="lm-header">
        <div>
          <h1>{{ title }}</h1>
          <p v-if="description">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="lm-actions">
          <slot name="actions" />
        </div>
      </header>
      <slot />
    </div>
  </main>
</template>

<style>
.lm-space {
  height: 100%;
  overflow: auto;
  background: var(--ui-bg);
  color: var(--ui-text);
}
.lm-wrap {
  max-width: 84rem;
  margin: auto;
  padding: clamp(1.05rem, 3.8vw, 3.5rem);
}
.lm-header,
.lm-bar,
.lm-row,
.lm-actions,
.lm-crumb a {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.lm-header,
.lm-bar,
.lm-row {
  justify-content: space-between;
}
.lm-header {
  align-items: flex-start;
  margin-bottom: 1.75rem;
  flex-wrap: wrap;
}
.lm-header > div:first-child {
  min-width: 0;
  flex: 1 1 20rem;
}
.lm-actions {
  flex-shrink: 0;
}
.lm-header h1,
.lm-space h2,
.lm-hero h2,
.lm-card-title {
  font-family: Georgia, 'Times New Roman', serif;
  color: var(--ui-text-highlighted);
  font-weight: 600;
  letter-spacing: -0.035em;
  line-height: 1.15;
}
.lm-header h1 {
  font-size: clamp(2rem, 4vw, 3.05rem);
}
.lm-space h2 {
  font-size: clamp(1.4rem, 2.4vw, 2rem);
}
.lm-header p,
.lm-note,
.lm-crumb {
  color: var(--ui-text-muted);
  font-size: 0.875rem;
  line-height: 1.6;
}
.lm-header p {
  margin-top: 0.55rem;
}
.lm-crumb {
  margin-bottom: 1.5rem;
}
.lm-crumb a {
  width: fit-content;
  transition: color 0.15s ease;
}
.lm-crumb a:hover {
  color: var(--ui-primary);
}
.lm-hero {
  position: relative;
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  overflow: hidden;
  border-radius: 1rem;
  background: color-mix(in srgb, var(--ui-primary) 11%, var(--ui-bg));
  margin-bottom: 2.5rem;
}
.lm-hero-copy {
  padding: clamp(1.5rem, 3vw, 3rem);
  display: grid;
  justify-items: start;
  gap: 1rem;
  align-content: center;
}
.lm-hero h2 {
  font-size: clamp(1.75rem, 2.8vw, 2.5rem);
  overflow-wrap: anywhere;
}
.lm-art {
  position: relative;
  overflow: hidden;
  min-height: 15rem;
  background: color-mix(in srgb, var(--ui-primary) 16%, var(--ui-bg));
}
.lm-paper {
  position: absolute;
  inset: 1.4rem 10% -2.5rem;
  transform: rotate(3.5deg);
  background: var(--ui-bg);
  padding: 1.4rem 1.5rem;
  box-shadow: 0.8rem 0.8rem 0 color-mix(in srgb, var(--ui-primary) 12%, transparent);
  border-radius: 0.5rem;
  border: 1px solid var(--ui-border);
}
.lm-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: clamp(1.5rem, 3vw, 3rem);
}
.lm-bar {
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
.lm-row {
  border-top: 1px solid var(--ui-border);
  padding: 0.95rem 0.35rem;
  overflow-wrap: anywhere;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}
a.lm-row:hover,
button.lm-row:hover,
.lm-tile:hover {
  color: var(--ui-primary);
}
a.lm-row:hover,
button.lm-row:hover {
  background: color-mix(in srgb, var(--ui-primary) 5%, transparent);
}
.lm-row-main {
  flex: 1;
  min-width: 0;
}
.lm-row-main strong {
  display: block;
  color: var(--ui-text-highlighted);
}
.lm-box,
.lm-tile {
  border: 1px solid var(--ui-border);
  border-radius: 0.85rem;
  padding: clamp(1.1rem, 2vw, 1.6rem);
  background: var(--ui-bg);
  transition: border-color 0.15s ease;
}
.lm-tile {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}
.lm-tile:hover {
  border-color: color-mix(in srgb, var(--ui-primary) 45%, var(--ui-border));
}
.lm-icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  border-radius: 0.65rem;
  padding: 0.7rem;
  background: color-mix(in srgb, var(--ui-primary) 10%, var(--ui-bg));
  color: var(--ui-primary);
}
.lm-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  gap: 1rem;
}
.lm-stat-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  padding-top: 0.25rem;
}
.lm-stat {
  display: flex;
  flex-direction: column;
}
.lm-stat b {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 1.5rem;
  color: var(--ui-text-highlighted);
  line-height: 1.1;
}
.lm-stat small {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}
@media (max-width: 820px) {
  .lm-grid {
    grid-template-columns: 1fr;
  }
  .lm-art {
    display: none;
  }
  .lm-hero {
    grid-template-columns: 1fr;
  }
  .lm-actions {
    flex-wrap: wrap;
  }
}
</style>
