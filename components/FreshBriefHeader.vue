<script setup lang="ts">
import { useFrontmatter } from 'valaxy'

const fm = useFrontmatter<{
  type: 'daily' | 'weekly'
  mark?: boolean
  description: string
  topics: string[]
  itemCount: number
  periodStart?: string
  periodEnd?: string
  audio?: string
  cover?: string
}>()

const topicColors: Record<string, string> = {
  大模型: 'topic--ai',
  程序员: 'topic--dev',
  科技: 'topic--tech',
  客服与对话: 'topic--cx',
  投资: 'topic--invest',
  股票证券: 'topic--market',
}
</script>

<template>
  <header class="brief-header" :class="{ 'brief-header--weekly': fm.type === 'weekly' }">
    <div class="brief-header__top">
      <AppLink to="/fresh/" class="brief-header__back">← 返回新鲜事</AppLink>
      <div class="brief-header__meta">
        <span class="brief-header__badge">
          {{ fm.type === 'weekly' ? '一周回顾' : '每日简报' }}
        </span>
        <span v-if="fm.mark" class="brief-header__mark">★ 精选留存</span>
        <span v-if="fm.type === 'weekly' && fm.periodStart">{{ fm.periodStart }} — {{ fm.periodEnd }}</span>
        <span v-if="fm.itemCount">{{ fm.itemCount }} 条要闻</span>
      </div>
    </div>
    <p class="brief-header__intro">{{ fm.description }}</p>
    <img v-if="fm.cover" :src="fm.cover" alt="周报封面" class="brief-header__cover">
    <div v-if="fm.audio" class="brief-header__audio">
      <span>🎧 今日早安语音播报</span>
      <audio :src="fm.audio" controls preload="none" />
    </div>
    <div v-if="fm.topics?.length" class="brief-header__topics">
      <span
        v-for="topic in fm.topics"
        :key="topic"
        :class="topicColors[topic] || ''"
      >
        {{ topic }}
      </span>
    </div>
  </header>
</template>

<style scoped lang="scss">
.brief-header {
  position: relative;
  margin-bottom: 2rem;
  padding: 1.5rem 1.75rem;
  border: 1px solid var(--va-c-divider);
  border-top: 3px solid var(--va-c-primary);
  border-radius: 1rem;
  background: var(--va-c-bg-soft);

  &--weekly {
    border-top-color: #f59e0b;
  }

  &__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  &__back {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--va-c-primary);
    text-decoration: none;

    &:hover { text-decoration: underline; }
  }

  &__meta,
  &__topics {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    color: var(--va-c-text-light);
    font-size: 0.75rem;
  }

  &__badge {
    padding: 0.16rem 0.6rem;
    border-radius: 999px;
    background: rgba(0, 120, 231, 0.12);
    color: var(--va-c-primary);
    font-weight: 700;
  }

  &--weekly &__badge {
    background: rgba(245, 158, 11, 0.14);
    color: #d97706;
  }

  &__mark {
    padding: 0.14rem 0.55rem;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.16);
    border: 1px solid rgba(245, 158, 11, 0.35);
    color: #d97706;
    font-weight: 700;
  }

  &__intro {
    margin: 1rem 0;
    color: var(--va-c-text);
    font-size: 0.98rem;
    line-height: 1.85;
  }

  &__cover {
    width: 100%;
    max-height: 260px;
    object-fit: cover;
    border-radius: 0.75rem;
    margin: 0.5rem 0 1rem;
  }

  &__audio {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    margin: 0.75rem 0 1rem;
    padding: 0.65rem 0.9rem;
    border-radius: 0.75rem;
    background: rgba(0, 120, 231, 0.06);
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--va-c-text);

    audio {
      flex: 1;
      min-width: 220px;
      height: 34px;
    }
  }

  &__topics span {
    padding: 0.16rem 0.55rem;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 600;
    background: var(--va-c-bg-light);
  }
}

.topic--ai { background: rgba(99, 102, 241, 0.12) !important; color: #4f46e5; }
.topic--dev { background: rgba(14, 165, 233, 0.12) !important; color: #0284c7; }
.topic--tech { background: rgba(16, 185, 129, 0.12) !important; color: #059669; }
.topic--cx { background: rgba(236, 72, 153, 0.12) !important; color: #db2777; }
.topic--invest { background: rgba(245, 158, 11, 0.14) !important; color: #d97706; }
.topic--market { background: rgba(239, 68, 68, 0.12) !important; color: #dc2626; }
</style>
