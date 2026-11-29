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
        <p class="fresh-page__eyebrow">科技 · 商业 · 市场</p>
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
  max-width: 1040px;
  margin: 0 auto;
  padding: 0 1.25rem;

  &__header {
    padding: 3.5rem 0 2.5rem;
    text-align: center;

    h1 {
      margin: 0.75rem 0;
      font-size: clamp(2rem, 5vw, 3rem);
      font-weight: 800;
      letter-spacing: 0.08em;
    }
  }

  &__eyebrow {
    color: var(--va-c-primary);
    font-size: 0.75rem;
    letter-spacing: 0.2em;
  }

  &__desc {
    color: var(--va-c-text-light);
    font-size: 0.875rem;
    line-height: 1.8;
  }

  &__comment {
    margin-top: 2rem;
  }
}
</style>
