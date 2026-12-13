<script setup lang="ts">
import type { Post } from 'valaxy'
import { useFrontmatter, usePostTitle, useSiteConfig } from 'valaxy'
import { computed } from 'vue'

const fm = useFrontmatter<{
  description?: string
}>()

const siteConfig = useSiteConfig()
const title = usePostTitle(computed(() => fm.value as Post))
</script>

<template>
  <YunLayoutWrapper>
    <div class="graph-page">
      <header class="graph-page__header">
        <p class="graph-page__eyebrow">KNOWLEDGE CONSTELLATION · 语义星图 · 跨界联结</p>
        <h1>{{ title }}</h1>
        <p class="graph-page__desc">
          {{ fm.description || '跨越 Agent 智能、工程规范、职场博弈、宏观周期与生活美学的双层语义图谱。点亮任意星辰，顺着概念丝线穿行整座数字花园。' }}
        </p>
      </header>

      <ClientOnly>
        <KnowledgeGraph />
        <template #fallback>
          <div class="graph-page__skeleton">
            正在渲染知识星图……
          </div>
        </template>
      </ClientOnly>

      <YunComment
        v-if="siteConfig.comment.enable && fm.comment !== false"
        class="graph-page__comment"
      />
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.graph-page {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 1.25rem 3.25rem;

  &__header {
    padding: 2rem 0 1.35rem;
    text-align: center;

    h1 {
      margin: 0.4rem 0 0.45rem;
      font-size: clamp(1.85rem, 4.2vw, 2.65rem);
      font-weight: 800;
      letter-spacing: 0.06em;
      color: var(--va-c-text);
    }
  }

  &__eyebrow {
    margin: 0;
    color: var(--va-c-primary);
    font-size: 0.72rem;
    font-weight: 650;
    letter-spacing: 0.16em;
    opacity: 0.9;
  }

  &__desc {
    max-width: 680px;
    margin: 0 auto;
    color: var(--va-c-text-light);
    font-size: 0.875rem;
    line-height: 1.75;
  }

  &__skeleton {
    display: grid;
    place-items: center;
    height: 520px;
    border: 1px solid var(--va-c-divider);
    border-radius: 1.15rem;
    background: var(--va-c-bg-soft);
    color: var(--va-c-text-light);
    font-size: 0.9rem;
  }

  &__comment {
    margin-top: 2.5rem;
  }
}
</style>
