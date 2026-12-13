<script setup lang="ts">
import type { Post } from 'valaxy'
import { useFrontmatter, usePostTitle, useSiteConfig } from 'valaxy'
import { computed } from 'vue'

const fm = useFrontmatter<{
  folder?: string
  description?: string
}>()

const siteConfig = useSiteConfig()
const title = usePostTitle(computed(() => fm.value as Post))
const folder = computed(() => fm.value.folder || 'fresh')
</script>

<template>
  <YunLayoutWrapper>
    <div class="fresh-page">
      <header class="fresh-page__header">
        <p class="fresh-page__eyebrow">FRONTIER BRIEFING · 科技 · 商业 · 市场</p>
        <h1>{{ title }}</h1>
        <p class="fresh-page__desc">{{ fm.description }}</p>
      </header>

      <FreshTimeline :folder="folder" />

      <YunComment
        v-if="siteConfig.comment.enable && fm.comment !== false"
        class="fresh-page__comment"
      />
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.fresh-page {
  width: 100%;
  max-width: 1060px;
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
