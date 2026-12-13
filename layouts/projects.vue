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
    <div class="projects-page">
      <header class="projects-page__header">
        <p class="projects-page__eyebrow">OPEN SOURCE & WORKS · 研究 · 工程 · 造物</p>
        <h1>{{ title }}</h1>
        <p class="projects-page__desc">
          {{ fm.description || '从大模型持续学习、知识图谱到高并发系统与工具实验，每一件作品都是一次具体的探索。' }}
        </p>
      </header>

      <ProjectGallery />

      <YunComment
        v-if="siteConfig.comment.enable && fm.comment !== false"
        class="projects-page__comment"
      />
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.projects-page {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 1.25rem 3rem;

  &__header {
    padding: 2.25rem 0 1.5rem;
    text-align: center;

    h1 {
      margin: 0.45rem 0 0.45rem;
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
    max-width: 600px;
    margin: 0 auto;
    color: var(--va-c-text-light);
    font-size: 0.875rem;
    line-height: 1.75;
  }

  &__comment {
    margin-top: 2.5rem;
  }
}
</style>
