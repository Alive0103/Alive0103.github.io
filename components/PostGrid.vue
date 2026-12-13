<script lang="ts" setup>
import type { Post } from 'valaxy'
import { usePageList, useValaxyI18n } from 'valaxy'
import { computed, ref } from 'vue'

const props = withDefaults(defineProps<{
  /** 要聚合的目录（相对 pages 根），如 essays / posts/tech */
  folder: string
  /** 宽屏下的列数 */
  columns?: 2 | 3
}>(), {
  columns: 3,
})

const { $tO } = useValaxyI18n()
const pageList = usePageList()

const query = ref('')
const scope = ref<'all' | 'deep' | 'short'>('all')

const scopes: { id: 'all' | 'deep' | 'short', label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'deep', label: '深度长文' },
  { id: 'short', label: '短篇随想' },
]

/** 6 套低饱和杂志双色盘（明暗均耐看） */
const palettes = [
  { bg: 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)', darkBg: 'linear-gradient(135deg, #1e2238 0%, #272c4a 100%)', ink: '#4338ca', darkInk: '#a5b4fc' },
  { bg: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)', darkBg: 'linear-gradient(135deg, #182c27 0%, #1f3a33 100%)', ink: '#047857', darkInk: '#6ee7b7' },
  { bg: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)', darkBg: 'linear-gradient(135deg, #2e261a 0%, #3b301f 100%)', ink: '#b45309', darkInk: '#fcd34d' },
  { bg: 'linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%)', darkBg: 'linear-gradient(135deg, #2f1d2b 0%, #3d2437 100%)', ink: '#be185d', darkInk: '#f9a8d4' },
  { bg: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)', darkBg: 'linear-gradient(135deg, #172936 0%, #1e3647 100%)', ink: '#0369a1', darkInk: '#7dd3fc' },
  { bg: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)', darkBg: 'linear-gradient(135deg, #251e36 0%, #312747 100%)', ink: '#6d28d9', darkInk: '#c4b5fd' },
]

const prefix = computed(() => `/${props.folder}/`)

function parseWordNum(raw: unknown): number {
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase()
    if (s.endsWith('k')) return Math.round(Number.parseFloat(s) * 1000)
    return Number.parseInt(s.replace(/,/g, ''), 10) || 0
  }
  return 0
}

const allItems = computed(() => pageList.value
  .filter(post => post.path?.startsWith(prefix.value) && !post.path!.endsWith('/'))
  .sort((a, b) => +new Date(b.date || 0) - +new Date(a.date || 0))
  .map((post: Post, idx: number) => {
    const title = $tO(post.title ?? '')
    const hash = [...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
    const palette = palettes[hash % palettes.length]
    const words = parseWordNum(post.wordCount)
    const isDeep = words >= 800 || (Number(post.readingTime) || 0) >= 3
    const category = Array.isArray(post.categories)
      ? post.categories[0]
      : (post.categories || (props.folder === 'essays' ? '随笔' : '文章'))

    return {
      path: post.path!,
      index: `N°${String(idx + 1).padStart(2, '0')}`,
      title,
      glyph: title.replace(/[「」《》【】\s·—\-:：]/g, '').slice(0, 1) || '文',
      cover: post.cover || post.excerpt?.match(/<img[^>]+src="([^"]+)"/)?.[1] || '',
      digest: post.excerpt?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || '',
      date: post.date
        ? new Date(post.date).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '.')
        : '',
      wordCount: post.wordCount,
      readingTime: post.readingTime,
      isDeep,
      category,
      palette,
      draft: Boolean(post.draft),
    }
  }))

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return allItems.value.filter((item) => {
    if (scope.value === 'deep' && !item.isDeep) return false
    if (scope.value === 'short' && item.isDeep) return false
    if (!q) return true
    return item.title.toLowerCase().includes(q) || item.digest.toLowerCase().includes(q)
  })
})

function countFor(id: 'all' | 'deep' | 'short') {
  if (id === 'all') return allItems.value.length
  if (id === 'deep') return allItems.value.filter(i => i.isDeep).length
  return allItems.value.filter(i => !i.isDeep).length
}
</script>

<template>
  <div class="post-grid-wrap">
    <!-- 顶部极简筛选与即时检索栏 -->
    <div v-if="allItems.length > 3" class="post-grid__bar">
      <div class="post-grid__tabs" role="group" aria-label="篇幅筛选">
        <button
          v-for="tab in scopes"
          :key="tab.id"
          type="button"
          :aria-pressed="scope === tab.id"
          @click="scope = tab.id"
        >
          <span>{{ tab.label }}</span>
          <span class="post-grid__tab-num">{{ countFor(tab.id) }}</span>
        </button>
      </div>

      <div class="post-grid__search">
        <span class="post-grid__search-icon" aria-hidden="true">⌕</span>
        <input
          v-model="query"
          type="search"
          placeholder="搜索标题或摘要…"
          aria-label="搜索当前列表文章"
        >
        <button
          v-if="query"
          type="button"
          class="post-grid__clear"
          aria-label="清空搜索"
          @click="query = ''"
        >
          ✕
        </button>
      </div>
    </div>

    <!-- 卡片网格 -->
    <div class="post-grid" :style="{ '--pg-cols': columns }">
      <AppLink
        v-for="item in filtered"
        :key="item.path"
        :to="item.path"
        class="post-card"
        :style="{
          '--card-bg': item.palette.bg,
          '--card-dark-bg': item.palette.darkBg,
          '--card-ink': item.palette.ink,
          '--card-dark-ink': item.palette.darkInk,
        }"
      >
        <div class="post-card__cover">
          <span v-if="item.draft" class="post-card__draft">草稿</span>

          <template v-if="item.cover">
            <img :src="item.cover" :alt="item.title" loading="lazy">
            <span class="post-card__scrim" aria-hidden="true" />
          </template>

          <!-- 生成式几何杂志封面（无配图时） -->
          <div v-else class="post-card__art">
            <span class="post-card__dots" aria-hidden="true" />
            <span class="post-card__index">{{ item.index }}</span>
            <span class="post-card__glyph" aria-hidden="true">{{ item.glyph }}</span>
          </div>

          <div class="post-card__badges">
            <span class="post-card__cat">{{ item.category }}</span>
            <span v-if="item.readingTime" class="post-card__time">
              {{ item.readingTime }} min
            </span>
            <span v-else class="post-card__time">短札</span>
          </div>
        </div>

        <div class="post-card__body">
          <h3 class="post-card__title">
            {{ item.title }}
          </h3>
          <p v-if="item.digest" class="post-card__digest">
            {{ item.digest }}
          </p>
          <p v-else class="post-card__digest post-card__digest--muted">
            点击阅读这篇随想札记…
          </p>

          <div class="post-card__meta">
            <div class="post-card__meta-left">
              <time v-if="item.date">{{ item.date }}</time>
              <span v-if="item.wordCount">{{ item.wordCount }} 字</span>
            </div>
            <span class="post-card__more" aria-hidden="true">阅读 →</span>
          </div>
        </div>
      </AppLink>
    </div>

    <p v-if="!filtered.length" class="post-grid__empty">
      <template v-if="query">
        没有找到包含「{{ query }}」的文章，试试换个关键词。
      </template>
      <template v-else>
        「{{ folder }}」下暂时没有符合筛选条件的内容。
      </template>
    </p>
  </div>
</template>

<style scoped lang="scss">
.post-grid-wrap {
  button {
    cursor: pointer;
    font: inherit;
    border: none;
    background: transparent;
  }
}

.post-grid__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  margin-bottom: 1.5rem;
  border-bottom: 1px solid var(--va-c-divider);
}

.post-grid__tabs {
  display: flex;
  align-items: center;
  gap: 0.25rem;

  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.6rem 0.82rem;
    color: var(--va-c-text-light);
    font-size: 0.86rem;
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
        left: 0.55rem;
        right: 0.55rem;
        bottom: -1px;
        height: 2px;
        border-radius: 2px;
        background: var(--va-c-primary);
      }
    }
  }
}

.post-grid__tab-num {
  font-size: 0.72rem;
  opacity: 0.65;
  font-variant-numeric: tabular-nums;
}

.post-grid__search {
  position: relative;
  display: inline-flex;
  align-items: center;
  margin-bottom: 0.38rem;
  width: min(240px, 100%);

  input {
    width: 100%;
    padding: 0.36rem 1.8rem 0.36rem 1.85rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 999px;
    background: var(--va-c-bg-light);
    color: var(--va-c-text);
    font: inherit;
    font-size: 0.78rem;
    outline: none;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;

    &::placeholder {
      color: var(--va-c-text-light);
      opacity: 0.65;
    }

    &::-webkit-search-cancel-button,
    &::-webkit-search-decoration {
      -webkit-appearance: none;
      appearance: none;
      display: none;
    }

    &:focus {
      border-color: var(--va-c-primary);
      box-shadow: 0 0 0 3px rgba(0, 120, 231, 0.12);
    }
  }
}

.post-grid__search-icon {
  position: absolute;
  left: 0.68rem;
  color: var(--va-c-text-light);
  font-size: 0.92rem;
  pointer-events: none;
}

.post-grid__clear {
  position: absolute;
  right: 0.45rem;
  padding: 0.1rem 0.3rem;
  color: var(--va-c-text-light);
  font-size: 0.72rem;

  &:hover { color: var(--va-c-text); }
}

.post-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.3rem;
  width: 100%;

  @media (min-width: 640px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (min-width: 1024px) {
    grid-template-columns: repeat(var(--pg-cols, 3), minmax(0, 1fr));
  }
}

.post-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.95rem;
  background-color: var(--va-c-bg-light);
  text-decoration: none;
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.26s ease, box-shadow 0.26s ease;

  &:hover {
    transform: translateY(-4px);
    border-color: rgba(0, 120, 231, 0.32);
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.08);

    .post-card__cover img {
      transform: scale(1.05);
    }

    .post-card__glyph {
      transform: translate(-4px, -4px) scale(1.06);
      opacity: 0.28;
    }

    .post-card__more {
      opacity: 1;
      transform: translateX(2px);
      color: var(--va-c-primary);
    }
  }

  &__cover {
    position: relative;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: var(--va-c-bg-soft);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
    }
  }

  &__scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(to top, rgba(15, 23, 42, 0.48) 0%, transparent 55%);
    pointer-events: none;
  }

  /* 生成式几何杂志封面 */
  &__art {
    position: relative;
    width: 100%;
    height: 100%;
    background: var(--card-bg);
    color: var(--card-ink);
    overflow: hidden;
  }

  &__dots {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(currentColor 1px, transparent 1px);
    background-size: 14px 14px;
    opacity: 0.14;
    pointer-events: none;
  }

  &__index {
    position: absolute;
    top: 0.85rem;
    left: 1rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    opacity: 0.72;
  }

  &__glyph {
    position: absolute;
    right: 0.75rem;
    bottom: -0.65rem;
    font-family: Georgia, 'Songti SC', 'Noto Serif SC', serif;
    font-size: 5.4rem;
    font-weight: 800;
    line-height: 1;
    opacity: 0.18;
    user-select: none;
    pointer-events: none;
    transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease;
  }

  &__draft {
    position: absolute;
    top: 0.7rem;
    right: 0.75rem;
    z-index: 2;
    padding: 0.14rem 0.58rem;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.92);
    color: #fff;
    font-size: 0.7rem;
    font-weight: 700;
  }

  &__badges {
    position: absolute;
    left: 0.85rem;
    right: 0.85rem;
    bottom: 0.75rem;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: none;
  }

  &__cat,
  &__time {
    padding: 0.16rem 0.52rem;
    border-radius: 0.38rem;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    background: rgba(255, 255, 255, 0.78);
    color: #1e293b;
    font-size: 0.68rem;
    font-weight: 650;
  }

  &__time {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    opacity: 0.92;
  }

  &__body {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    padding: 1.05rem 1.15rem 1.1rem;
  }

  &__title {
    margin: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    color: var(--va-c-text);
    font-size: 1.02rem;
    font-weight: 700;
    line-height: 1.48;
  }

  &__digest {
    margin: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    color: var(--va-c-text-light);
    font-size: 0.82rem;
    line-height: 1.68;

    &--muted {
      opacity: 0.55;
      font-style: italic;
    }
  }

  &__meta {
    margin-top: auto;
    padding-top: 0.7rem;
    border-top: 1px solid var(--va-c-divider);
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--va-c-text-light);
    font-size: 0.73rem;
  }

  &__meta-left {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    opacity: 0.82;
  }

  &__more {
    font-size: 0.73rem;
    font-weight: 600;
    opacity: 0.65;
    transition: transform 0.2s ease, opacity 0.2s ease, color 0.2s ease;
  }
}

.post-grid__empty {
  padding: 3.5rem 1rem;
  text-align: center;
  color: var(--va-c-text-light);
  font-size: 0.875rem;
}

@media (max-width: 639px) {
  .post-grid__search {
    width: 100%;
    margin-bottom: 0.65rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .post-card,
  .post-card__glyph,
  .post-card__cover img {
    transition: none;
  }
}
</style>

<style lang="scss">
html.dark .post-grid-wrap {
  .post-card__art {
    background: var(--card-dark-bg);
    color: var(--card-dark-ink);
  }

  .post-card__cat,
  .post-card__time {
    background: rgba(15, 23, 42, 0.62);
    color: #e2e8f0;
  }
}
</style>
