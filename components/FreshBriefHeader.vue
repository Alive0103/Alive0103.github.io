<script setup lang="ts">
import { useFrontmatter } from 'valaxy'

const fm = useFrontmatter<{
  type: 'daily' | 'weekly'
  description: string
  topics: string[]
  itemCount: number
  periodStart?: string
  periodEnd?: string
}>()
</script>

<template>
  <header class="brief-header">
    <AppLink to="/fresh/" class="brief-header__back">← 新鲜事</AppLink>
    <div class="brief-header__meta">
      <span>{{ fm.type === 'weekly' ? '一周回顾' : '每日简报' }}</span>
      <span v-if="fm.type === 'weekly'">{{ fm.periodStart }} — {{ fm.periodEnd }}</span>
      <span>{{ fm.itemCount }} 条要闻</span>
    </div>
    <p class="brief-header__intro">{{ fm.description }}</p>
    <div class="brief-header__topics">
      <span v-for="topic in fm.topics" :key="topic">{{ topic }}</span>
    </div>
  </header>
</template>

<style scoped lang="scss">
.brief-header {
  margin-bottom: 2rem;
  padding-bottom: 1.5rem;
  border-bottom: 1px solid var(--va-c-divider);

  &__back { font-size: 0.8125rem; }

  &__meta,
  &__topics {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    color: var(--va-c-text-light);
    font-size: 0.75rem;
  }

  &__meta { margin-top: 1.5rem; }

  &__intro {
    margin: 1rem 0;
    font-size: 1rem;
    line-height: 1.9;
  }

  &__topics span {
    padding: 0.125rem 0.5rem;
    border-radius: 0.25rem;
    background: var(--va-c-bg-soft);
  }
}
</style>
