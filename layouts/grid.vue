<script setup lang="ts">
import type { Post } from 'valaxy'
import { useFrontmatter, usePostTitle, useSiteConfig } from 'valaxy'
import { computed } from 'vue'

const fm = useFrontmatter<{
  folder?: string
  columns?: 2 | 3
  description?: string
}>()

const siteConfig = useSiteConfig()
const title = usePostTitle(computed(() => fm.value as Post))
const folder = computed(() => fm.value.folder || 'essays')
const columns = computed<2 | 3>(() => fm.value.columns ?? 3)
const eyebrow = computed(() =>
  folder.value === 'essays'
    ? 'ESSAYS & NOTES · 随笔 · 观察 · 札记'
    : 'ARCHIVE & ARTICLES · 技术 · 思考 · 沉淀',
)
</script>

<template>
  <YunLayoutWrapper>
    <div class="grid-page">
      <header class="grid-page__header">
        <p class="grid-page__eyebrow">{{ eyebrow }}</p>
        <h1>{{ title }}</h1>
        <p v-if="fm.description" class="grid-page__desc">
          {{ fm.description }}
        </p>
      </header>

      <PostGrid :folder="folder" :columns="columns" />

      <YunComment
        v-if="siteConfig.comment.enable && fm.comment !== false"
        class="grid-page__comment"
      />
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.grid-page {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 1.25rem 3rem;

  &__header {
    padding: 2.25rem 0 1.5rem;
    text-align: center;

    h1 {
      margin: 0.45rem 0 0.4rem;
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
    font-weight: 600;
    letter-spacing: 0.16em;
    opacity: 0.9;
  }

  &__desc {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.875rem;
    line-height: 1.7;
  }

  &__comment {
    margin-top: 2.5rem;
  }
}
</style>
