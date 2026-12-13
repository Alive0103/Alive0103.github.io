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
const folder = computed(() => fm.value.folder || 'books')
const columns = computed<2 | 3>(() => (fm.value.columns === 3 ? 3 : 2))
</script>

<template>
  <YunLayoutWrapper>
    <div class="shelf-page">
      <header class="shelf-page__header">
        <p class="shelf-page__eyebrow">READING ROOM · 阅读 · 摘录 · 思考</p>
        <h1>{{ title }}</h1>
        <p class="shelf-page__desc">
          {{ fm.description || '读过的书，和翻页时留下的手札' }}
        </p>
      </header>

      <BookShelf :folder="folder" :columns="columns" />

      <YunComment
        v-if="siteConfig.comment.enable && fm.comment !== false"
        class="shelf-page__comment"
      />
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.shelf-page {
  width: 100%;
  max-width: 1080px;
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
