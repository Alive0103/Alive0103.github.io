<script setup lang="ts">
import type { Post } from 'valaxy'
import { usePageList, useValaxyI18n } from 'valaxy'
import { computed, ref } from 'vue'

type FreshPost = Post & {
  type?: 'daily' | 'weekly'
  mark?: boolean
  description?: string
  highlights?: string[]
  topics?: string[]
  itemCount?: number
  periodStart?: string
  periodEnd?: string
}

const DAILY_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

const props = defineProps<{ folder: string }>()
const { $tO } = useValaxyI18n()
const pageList = usePageList()
const edition = ref('全部')
const topic = ref('全部领域')
const viewMode = ref<'cards' | 'list'>('cards')
const flippedPaths = ref<Record<string, boolean>>({})

const editions = ['全部', '日报', '周报', '精选']
const topics = ['全部领域', '大模型', '程序员', '科技', '客服与对话', '投资', '股票证券']

const topicColors: Record<string, string> = {
  大模型: 'topic--ai',
  程序员: 'topic--dev',
  科技: 'topic--tech',
  客服与对话: 'topic--cx',
  投资: 'topic--invest',
  股票证券: 'topic--market',
}

const formatDate = (value: string | Date) => new Date(value).toLocaleDateString('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
})

const items = computed(() => {
  const cutoff = Date.now() - DAILY_RETENTION_DAYS * DAY_MS
  return (pageList.value as FreshPost[])
    .filter(post => {
      if (!post.path?.startsWith(`/${props.folder}/`) || post.path.endsWith('/') || post.draft)
        return false
      // 周报长期展示；日报默认展示近 30 天内，或已标记 mark: true 的精选留存
      if (post.type !== 'weekly' && !post.mark) {
        const ts = post.date ? +new Date(post.date) : 0
        if (!ts || ts < cutoff)
          return false
      }
      return true
    })
    .sort((a, b) => +new Date(b.date!) - +new Date(a.date!))
    .map(post => ({
      path: post.path!,
      title: $tO(post.title ?? ''),
      edition: post.type === 'weekly' ? '周报' : '日报',
      isWeekly: post.type === 'weekly',
      marked: Boolean(post.mark),
      date: new Date(post.date!).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric' }),
      shortDate: formatDate(post.date!),
      period: post.type === 'weekly' && post.periodStart && post.periodEnd
        ? `${formatDate(post.periodStart)} — ${formatDate(post.periodEnd)}`
        : '',
      description: post.description || '',
      highlights: post.highlights ?? [],
      topics: post.topics ?? [],
      count: post.itemCount ?? 0,
    }))
})

const filtered = computed(() => items.value.filter(item => {
  const editionMatch = edition.value === '全部'
    || (edition.value === '精选' ? item.marked : item.edition === edition.value)
  const topicMatch = topic.value === '全部领域' || item.topics.includes(topic.value)
  return editionMatch && topicMatch
}))

const stats = computed(() => ({
  totalIssues: items.value.length,
  totalStories: items.value.reduce((sum, i) => sum + (i.count || 0), 0),
}))

const allFlipped = computed(() =>
  filtered.value.length > 0 && filtered.value.every(item => flippedPaths.value[item.path]),
)

function toggleFlip(path: string) {
  flippedPaths.value = {
    ...flippedPaths.value,
    [path]: !flippedPaths.value[path],
  }
}

function toggleAllFlip() {
  const next = !allFlipped.value
  const map: Record<string, boolean> = { ...flippedPaths.value }
  for (const item of filtered.value)
    map[item.path] = next
  flippedPaths.value = map
}

function topicClass(label: string) {
  return topicColors[label] || 'topic--default'
}
</script>

<template>
  <div class="fresh fresh-timeline">
    <!-- 极简一体式筛选导航 -->
    <div class="fresh__bar">
      <div class="fresh__tabs" role="group" aria-label="简报类型">
        <button
          v-for="label in editions"
          :key="label"
          type="button"
          :aria-pressed="edition === label"
          @click="edition = label"
        >
          {{ label }}
        </button>
      </div>

      <div class="fresh__meta-right">
        <span class="fresh__summary">
          {{ stats.totalIssues }} 期 · {{ stats.totalStories }} 条 · 日报留存 30 天
        </span>
        <span class="fresh__sep" aria-hidden="true">/</span>
        <button
          v-if="viewMode === 'cards' && filtered.length"
          type="button"
          class="fresh__ghost-btn"
          @click="toggleAllFlip"
        >
          {{ allFlipped ? '↺ 翻回正面' : '↻ 全部翻转' }}
        </button>
        <button
          type="button"
          class="fresh__ghost-btn"
          @click="viewMode = viewMode === 'cards' ? 'list' : 'cards'"
        >
          {{ viewMode === 'cards' ? '切换列表' : '切换卡片' }}
        </button>
      </div>
    </div>

    <!-- 轻量领域标签行 -->
    <div class="fresh__topics" role="group" aria-label="关注领域">
      <button
        v-for="label in topics"
        :key="label"
        type="button"
        :aria-pressed="topic === label"
        @click="topic = label"
      >
        <span v-if="label !== '全部领域'" class="fresh__dot" :class="topicClass(label)" aria-hidden="true" />
        {{ label }}
      </button>
    </div>

    <!-- 3D 翻转卡片视图 -->
    <div v-if="viewMode === 'cards'" class="fresh__grid" aria-live="polite">
      <article
        v-for="(item, index) in filtered"
        :key="item.path"
        class="flip-card"
        :class="{
          'flip-card--lead': index === 0,
          'flip-card--weekly': item.isWeekly,
          'is-flipped': Boolean(flippedPaths[item.path]),
        }"
        @click="toggleFlip(item.path)"
      >
        <div class="flip-card__inner">
          <!-- 正面：视觉封面 + 导语 + 头条预览 -->
          <div class="flip-card__face flip-card__front">
            <div class="flip-card__meta">
              <span class="flip-card__edition" :class="{ 'flip-card__edition--weekly': item.isWeekly }">
                {{ item.edition }}
              </span>
              <span class="flip-card__date">{{ item.period || item.date }}</span>
              <span v-if="item.count" class="flip-card__count">{{ item.count }} 条要闻</span>
              <span v-if="item.marked" class="flip-card__mark">★ 精选</span>
              <span v-if="index === 0" class="flip-card__latest">最新</span>
            </div>

            <h2 class="flip-card__title">
              <AppLink :to="item.path" @click.stop>{{ item.title }}</AppLink>
            </h2>

            <p class="flip-card__intro">{{ item.description }}</p>

            <ul v-if="index === 0 && item.highlights.length" class="flip-card__preview">
              <li v-for="h in item.highlights.slice(0, 4)" :key="h">{{ h }}</li>
            </ul>

            <div class="flip-card__footer">
              <div class="flip-card__tags">
                <span
                  v-for="label in item.topics"
                  :key="label"
                  class="topic-pill"
                  :class="topicClass(label)"
                >
                  {{ label }}
                </span>
              </div>
              <div class="flip-card__controls">
                <button
                  type="button"
                  class="flip-card__flip-btn"
                  :aria-label="`翻转查看${item.title}要闻`"
                  @click.stop="toggleFlip(item.path)"
                >
                  翻转速览 ↻
                </button>
                <AppLink
                  :to="item.path"
                  class="flip-card__read-btn"
                  :aria-label="`阅读${item.title}`"
                  @click.stop
                >
                  全文 ↗
                </AppLink>
              </div>
            </div>
          </div>

          <!-- 背面：完整编号要闻清单 + 直达全文 -->
          <div class="flip-card__face flip-card__back">
            <div class="flip-card__back-header">
              <div class="flip-card__back-title">
                <span class="flip-card__edition" :class="{ 'flip-card__edition--weekly': item.isWeekly }">
                  {{ item.edition }}要闻
                </span>
                <span>{{ item.period || item.shortDate }}</span>
              </div>
              <button
                type="button"
                class="flip-card__flip-btn"
                aria-label="翻回卡片正面"
                @click.stop="toggleFlip(item.path)"
              >
                ↺ 翻回封面
              </button>
            </div>

            <ol v-if="item.highlights.length" class="flip-card__headlines">
              <li v-for="(headline, hIdx) in item.highlights" :key="headline">
                <span class="flip-card__num">{{ String(hIdx + 1).padStart(2, '0') }}</span>
                <span>{{ headline }}</span>
              </li>
            </ol>
            <p v-else class="flip-card__intro">{{ item.description }}</p>

            <div class="flip-card__footer flip-card__footer--back">
              <span class="flip-card__back-stat">共 {{ item.count || item.highlights.length }} 条精选</span>
              <AppLink
                :to="item.path"
                class="flip-card__cta"
                :aria-label="`阅读完整${item.title}`"
                @click.stop
              >
                阅读完整{{ item.edition }} <span>↗</span>
              </AppLink>
            </div>
          </div>
        </div>
      </article>
    </div>

    <!-- 展开列表视图 -->
    <div v-else class="fresh__issues" aria-live="polite">
      <article
        v-for="(item, index) in filtered"
        :key="item.path"
        class="fresh-issue"
        :class="{ 'fresh-issue--lead': index === 0 }"
      >
        <div class="fresh-issue__meta">
          <span class="flip-card__edition" :class="{ 'flip-card__edition--weekly': item.isWeekly }">
            {{ item.edition }}
          </span>
          <span>{{ item.period || item.date }}</span>
          <span v-if="item.count">{{ item.count }} 条要闻</span>
          <span v-if="item.marked" class="flip-card__mark">★ 精选</span>
          <span v-if="index === 0" class="flip-card__latest">最新</span>
        </div>

        <h2><AppLink :to="item.path">{{ item.title }}</AppLink></h2>
        <p class="fresh-issue__intro">{{ item.description }}</p>
        <ul class="fresh-issue__headlines">
          <li v-for="headline in item.highlights" :key="headline">{{ headline }}</li>
        </ul>

        <div class="fresh-issue__footer">
          <div class="flip-card__tags">
            <span
              v-for="label in item.topics"
              :key="label"
              class="topic-pill"
              :class="topicClass(label)"
            >
              {{ label }}
            </span>
          </div>
          <AppLink :to="item.path" class="flip-card__cta" :aria-label="`阅读${item.title}`">
            阅读{{ item.edition }} <span aria-hidden="true">↗</span>
          </AppLink>
        </div>
      </article>
    </div>

    <p v-if="!filtered.length" class="fresh__empty">这个栏目暂时没有简报，换个筛选看看。</p>
  </div>
</template>

<style scoped lang="scss">
.fresh {
  button {
    cursor: pointer;
    font: inherit;
    border: none;
    background: transparent;
  }

  button:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--va-c-primary);
    outline-offset: 3px;
  }

  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    border-bottom: 1px solid var(--va-c-divider);
  }

  &__tabs {
    display: flex;
    align-items: center;
    gap: 0.25rem;

    button {
      position: relative;
      padding: 0.6rem 0.85rem;
      color: var(--va-c-text-light);
      font-size: 0.875rem;
      font-weight: 500;
      transition: color 0.2s ease;

      &:hover {
        color: var(--va-c-text);
      }

      &[aria-pressed='true'] {
        color: var(--va-c-primary);
        font-weight: 700;

        &::after {
          content: '';
          position: absolute;
          left: 0.6rem;
          right: 0.6rem;
          bottom: -1px;
          height: 2px;
          border-radius: 2px;
          background: var(--va-c-primary);
        }
      }
    }
  }

  &__meta-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding-bottom: 0.35rem;
    font-size: 0.76rem;
    color: var(--va-c-text-light);
  }

  &__summary {
    opacity: 0.8;
  }

  &__sep {
    opacity: 0.35;
  }

  &__ghost-btn {
    padding: 0.25rem 0.55rem;
    border-radius: 0.4rem;
    color: var(--va-c-text-light);
    font-size: 0.76rem;
    transition: background-color 0.18s ease, color 0.18s ease;

    &:hover {
      background: var(--va-c-bg-soft);
      color: var(--va-c-primary);
    }
  }

  &__topics {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.5rem;
    padding: 0.85rem 0 1.35rem;

    button {
      display: inline-flex;
      align-items: center;
      gap: 0.38rem;
      padding: 0.26rem 0.65rem;
      border-radius: 0.45rem;
      color: var(--va-c-text-light);
      font-size: 0.78rem;
      transition: background-color 0.18s ease, color 0.18s ease;

      &:hover {
        background: var(--va-c-bg-soft);
        color: var(--va-c-text);
      }

      &[aria-pressed='true'] {
        background: var(--va-c-bg-soft);
        color: var(--va-c-primary);
        font-weight: 600;
      }
    }
  }

  &__dot {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: currentColor;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.35rem;
  }

  &__issues { display: grid; gap: 1.35rem; }
  &__empty { padding: 4rem 1rem; color: var(--va-c-text-light); text-align: center; }
}

/* 3D 翻转卡片 */
.flip-card {
  perspective: 1400px;
  cursor: pointer;
  min-height: 390px;

  &--lead {
    grid-column: 1 / -1;
    min-height: 340px;
  }

  &__inner {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: inherit;
    transform-style: preserve-3d;
    transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &.is-flipped &__inner {
    transform: rotateY(180deg);
  }

  &__face {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: 1.45rem 1.6rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 0.95rem;
    background: var(--va-c-bg-light);
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.035);
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    overflow: hidden;
    transition: box-shadow 0.22s ease, border-color 0.22s ease, transform 0.22s ease;
  }

  &--lead &__front {
    border-top: 2px solid var(--va-c-primary);
  }

  &:hover &__face {
    border-color: rgba(0, 120, 231, 0.32);
    box-shadow: 0 10px 26px rgba(15, 23, 42, 0.07);
  }

  &__back {
    transform: rotateY(180deg);
    background: var(--va-c-bg-soft);
    border-color: rgba(0, 120, 231, 0.26);
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
    color: var(--va-c-text-light);
    font-size: 0.74rem;
  }

  &__edition {
    padding: 0.14rem 0.52rem;
    border-radius: 0.35rem;
    background: rgba(0, 120, 231, 0.1);
    color: var(--va-c-primary);
    font-weight: 700;
    font-size: 0.72rem;

    &--weekly {
      background: rgba(245, 158, 11, 0.12);
      color: #d97706;
    }
  }

  &__count {
    opacity: 0.8;
  }

  &__mark {
    padding: 0.12rem 0.48rem;
    border-radius: 0.35rem;
    background: rgba(245, 158, 11, 0.14);
    color: #d97706;
    font-size: 0.7rem;
    font-weight: 700;
  }

  &__latest {
    margin-left: auto;
    color: var(--va-c-primary);
    font-size: 0.72rem;
    font-weight: 700;
  }

  &__title {
    margin: 0.8rem 0 0.55rem;
    font-size: clamp(1.06rem, 1.9vw, 1.3rem);
    font-weight: 750;
    line-height: 1.45;
    text-wrap: balance;

    a {
      color: var(--va-c-text);
      text-decoration: none;
      &:hover { color: var(--va-c-primary); }
    }
  }

  &--lead &__title {
    font-size: clamp(1.22rem, 2.4vw, 1.58rem);
  }

  &__intro {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.86rem;
    line-height: 1.75;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__preview {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem 1.25rem;
    margin: 0.9rem 0 0;
    padding: 0.8rem 1rem;
    border-radius: 0.65rem;
    background: var(--va-c-bg-soft);
    list-style: none;
    font-size: 0.81rem;
    line-height: 1.5;

    li {
      position: relative;
      padding-left: 0.8rem;
      color: var(--va-c-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.54em;
        width: 0.32rem;
        height: 0.32rem;
        border-radius: 50%;
        background: var(--va-c-primary);
      }
    }
  }

  &__footer {
    margin-top: auto;
    padding-top: 0.85rem;
    border-top: 1px solid var(--va-c-divider);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }

  &__controls {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin-left: auto;
  }

  &__flip-btn {
    padding: 0.28rem 0.62rem;
    border-radius: 0.45rem;
    color: var(--va-c-text-light);
    font-size: 0.74rem;
    transition: background-color 0.18s ease, color 0.18s ease;

    &:hover {
      background: var(--va-c-bg-soft);
      color: var(--va-c-primary);
    }
  }

  &__read-btn {
    padding: 0.28rem 0.68rem;
    border-radius: 0.45rem;
    background: rgba(0, 120, 231, 0.08);
    color: var(--va-c-primary);
    font-size: 0.74rem;
    font-weight: 600;
    text-decoration: none;
    transition: background-color 0.18s ease, color 0.18s ease;

    &:hover {
      background: var(--va-c-primary);
      color: #fff;
    }
  }

  &__back-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.7rem;
    border-bottom: 1px solid var(--va-c-divider);
  }

  &__back-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.76rem;
    color: var(--va-c-text-light);
  }

  &__headlines {
    flex: 1;
    margin: 0.65rem 0;
    padding: 0 0.25rem 0.25rem 0;
    list-style: none;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    font-size: 0.81rem;
    line-height: 1.45;
    scrollbar-width: thin;

    li {
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      color: var(--va-c-text);
    }
  }

  &--lead &__headlines {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem 1.5rem;
    align-content: start;
  }

  &__num {
    flex-shrink: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.71rem;
    font-weight: 700;
    color: var(--va-c-primary);
  }

  &__back-stat {
    font-size: 0.74rem;
    color: var(--va-c-text-light);
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.36rem 0.85rem;
    border-radius: 0.5rem;
    background: var(--va-c-primary);
    color: #fff !important;
    font-size: 0.76rem;
    font-weight: 600;
    text-decoration: none;
    transition: opacity 0.18s ease;

    &:hover { opacity: 0.9; }
  }
}

/* 领域色标 */
.topic-pill {
  padding: 0.12rem 0.46rem;
  border-radius: 0.35rem;
  font-size: 0.68rem;
  font-weight: 600;
  background: var(--va-c-bg-soft);
  color: var(--va-c-text-light);
}

.topic--ai { background: rgba(99, 102, 241, 0.1); color: #4f46e5; }
.topic--dev { background: rgba(14, 165, 233, 0.1); color: #0284c7; }
.topic--tech { background: rgba(16, 185, 129, 0.1); color: #059669; }
.topic--cx { background: rgba(236, 72, 153, 0.1); color: #db2777; }
.topic--invest { background: rgba(245, 158, 11, 0.12); color: #d97706; }
.topic--market { background: rgba(239, 68, 68, 0.1); color: #dc2626; }

/* 展开列表模式 */
.fresh-issue {
  padding: 1.5rem 1.65rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.9rem;
  background: var(--va-c-bg-light);

  &--lead { border-top: 2px solid var(--va-c-primary); }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    color: var(--va-c-text-light);
    font-size: 0.74rem;
  }

  h2 {
    margin: 0.8rem 0 0.55rem;
    font-size: clamp(1.1rem, 2.2vw, 1.4rem);
    font-weight: 700;
    line-height: 1.45;

    a { color: var(--va-c-text); text-decoration: none; }
    a:hover { color: var(--va-c-primary); }
  }

  &__intro {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.87rem;
    line-height: 1.8;
  }

  &__headlines {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem 1.75rem;
    margin: 1.1rem 0;
    padding: 0;
    list-style: none;
    font-size: 0.85rem;
    line-height: 1.6;

    li { padding-left: 0.8rem; border-left: 2px solid var(--va-c-divider); }
  }

  &__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--va-c-divider);
  }
}

@media (max-width: 820px) {
  .fresh__grid {
    grid-template-columns: 1fr;
  }

  .flip-card--lead {
    min-height: 400px;
  }

  .flip-card--lead .flip-card__preview,
  .flip-card--lead .flip-card__headlines {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 639px) {
  .fresh__summary,
  .fresh__sep {
    display: none;
  }

  .flip-card {
    min-height: 360px;

    &__face { padding: 1.15rem; }
  }

  .fresh-issue {
    padding: 1.125rem;
    &__headlines { grid-template-columns: 1fr; }
  }
}

@media (prefers-reduced-motion: reduce) {
  .flip-card__inner { transition: none; }
}
</style>

<style lang="scss">
html.dark .fresh-timeline {
  .topic--ai { background: rgba(129, 140, 248, 0.16); color: #a5b4fc; }
  .topic--dev { background: rgba(56, 189, 248, 0.16); color: #7dd3fc; }
  .topic--tech { background: rgba(52, 211, 153, 0.16); color: #6ee7b7; }
  .topic--cx { background: rgba(244, 114, 182, 0.16); color: #f9a8d4; }
  .topic--invest { background: rgba(251, 191, 36, 0.16); color: #fcd34d; }
  .topic--market { background: rgba(248, 113, 113, 0.16); color: #fca5a5; }
}
</style>
