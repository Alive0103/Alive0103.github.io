<script lang="ts" setup>
import type { Post } from 'valaxy'
import { usePageList, useValaxyI18n } from 'valaxy'
import { computed, ref } from 'vue'

type BookPost = Post & { bookCover?: string, summary?: string }

const props = withDefaults(defineProps<{
  folder?: string
  columns?: 2 | 3
}>(), {
  folder: 'books',
  columns: 2,
})

const { $tO } = useValaxyI18n()
const pageList = usePageList()
const flipped = ref<Record<string, boolean>>({})

const prefix = computed(() => `/${props.folder}/`)

const items = computed(() => pageList.value
  .filter(post => post.path?.startsWith(prefix.value) && !post.path!.endsWith('/') && !post.draft)
  .sort((a, b) => +new Date(b.date!) - +new Date(a.date!))
  .map((post: BookPost, idx: number) => {
    const digest = post.excerpt?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || ''
    const title = $tO(post.title ?? '')
    const dateStr = post.date
      ? new Date(post.date).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit' }).replace('/', '.')
      : ''
    return {
      path: post.path!,
      index: `N°${String(idx + 1).padStart(2, '0')}`,
      title,
      author: post.author || '',
      cover: post.bookCover || post.cover || '',
      intro: post.description || digest,
      summary: post.summary || digest || post.description || '',
      date: dateStr,
      wordCount: post.wordCount,
      readingTime: post.readingTime,
    }
  }))

const allFlipped = computed(() =>
  items.value.length > 0 && items.value.every(item => flipped.value[item.path]),
)

function toggleFlip(path: string) {
  flipped.value = {
    ...flipped.value,
    [path]: !flipped.value[path],
  }
}

function toggleAll() {
  const next = !allFlipped.value
  const map: Record<string, boolean> = {}
  for (const item of items.value)
    map[item.path] = next
  flipped.value = map
}
</script>

<template>
  <div class="book-shelf-wrap">
    <div v-if="items.length" class="book-shelf__bar">
      <span class="book-shelf__count">
        已收录 <strong>{{ items.length }}</strong> 本阅读手札 · 点击卡片翻面速览核心摘录
      </span>
      <button type="button" class="book-shelf__flip-all" @click="toggleAll">
        {{ allFlipped ? '↺ 全部合上封面' : '↻ 全部翻看手札' }}
      </button>
    </div>

    <div class="book-shelf" :style="{ '--bs-cols': columns }">
      <article
        v-for="item in items"
        :key="item.path"
        class="book-card"
        :class="{ 'is-flipped': Boolean(flipped[item.path]) }"
        @click="toggleFlip(item.path)"
      >
        <div class="book-card__inner">
          <!-- 正面：拟真精装书封 + 书籍简介 -->
          <div class="book-card__face book-card__front">
            <div class="book-card__book-frame">
              <div class="book-card__cover">
                <img v-if="item.cover" :src="item.cover" :alt="item.title" loading="lazy">
                <div v-else class="book-card__fallback">
                  <span>{{ item.title.slice(0, 1) }}</span>
                </div>
                <span class="book-card__spine" aria-hidden="true" />
              </div>
              <span class="book-card__pages" aria-hidden="true" />
            </div>

            <div class="book-card__info">
              <div class="book-card__meta">
                <span class="book-card__idx">{{ item.index }}</span>
                <span v-if="item.date">{{ item.date }} 读毕</span>
              </div>

              <h2 class="book-card__title">
                <AppLink :to="item.path" @click.stop>{{ item.title }}</AppLink>
              </h2>

              <p v-if="item.author" class="book-card__author">
                {{ item.author }} 著
              </p>

              <p v-if="item.intro" class="book-card__desc">
                {{ item.intro }}
              </p>

              <div class="book-card__actions">
                <button
                  type="button"
                  class="book-card__btn-flip"
                  :aria-label="`翻看《${item.title}》手札`"
                  @click.stop="toggleFlip(item.path)"
                >
                  翻看手札 ↻
                </button>
                <AppLink
                  :to="item.path"
                  class="book-card__btn-read"
                  :aria-label="`阅读《${item.title}》完整笔记`"
                  @click.stop
                >
                  读笔记 ↗
                </AppLink>
              </div>
            </div>
          </div>

          <!-- 背面：读书手札核心感悟 + 直达全文 -->
          <div class="book-card__face book-card__back">
            <span class="book-card__quote-mark" aria-hidden="true">“</span>

            <div class="book-card__back-top">
              <div class="book-card__back-heading">
                <span class="book-card__tag">读书手札</span>
                <span class="book-card__back-book">《{{ item.title }}》</span>
              </div>
              <button
                type="button"
                class="book-card__btn-flip"
                aria-label="翻回书籍封面"
                @click.stop="toggleFlip(item.path)"
              >
                ↺ 合上
              </button>
            </div>

            <p class="book-card__summary">
              {{ item.summary }}
            </p>

            <div class="book-card__back-footer">
              <span class="book-card__stat">
                <template v-if="item.wordCount">约 {{ item.wordCount }} 字</template>
                <template v-if="item.readingTime"> · {{ item.readingTime }} 分钟读完</template>
              </span>
              <AppLink
                :to="item.path"
                class="book-card__cta"
                @click.stop
              >
                阅读完整笔记 <span>↗</span>
              </AppLink>
            </div>
          </div>
        </div>
      </article>
    </div>

    <p v-if="!items.length" class="book-shelf__empty">
      书架还空着，在 <code>pages/{{ folder }}/</code> 里为每本书新建一个 md 即可。
    </p>
  </div>
</template>

<style scoped lang="scss">
.book-shelf-wrap {
  button {
    cursor: pointer;
    font: inherit;
    border: none;
    background: transparent;
  }
}

.book-shelf__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 0.85rem;
  margin-bottom: 1.5rem;
  border-bottom: 1px solid var(--va-c-divider);
}

.book-shelf__count {
  font-size: 0.8rem;
  color: var(--va-c-text-light);

  strong {
    color: var(--va-c-text);
    font-weight: 700;
  }
}

.book-shelf__flip-all {
  padding: 0.3rem 0.7rem;
  border-radius: 0.45rem;
  color: var(--va-c-text-light);
  font-size: 0.76rem;
  transition: background-color 0.18s ease, color 0.18s ease;

  &:hover {
    background: var(--va-c-bg-soft);
    color: var(--va-c-primary);
  }
}

.book-shelf {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.35rem;
  width: 100%;

  @media (min-width: 820px) {
    grid-template-columns: repeat(var(--bs-cols, 2), minmax(0, 1fr));
  }
}

.book-card {
  perspective: 1400px;
  cursor: pointer;
  min-height: 245px;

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
    border: 1px solid var(--va-c-divider);
    border-radius: 1rem;
    background: var(--va-c-bg-light);
    box-shadow: 0 3px 14px rgba(15, 23, 42, 0.04);
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    overflow: hidden;
    transition: border-color 0.24s ease, box-shadow 0.24s ease;
  }

  &:hover &__face {
    border-color: rgba(176, 121, 58, 0.42);
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.08);
  }

  &:hover &__book-frame {
    transform: translateY(-3px) rotate(-1.5deg);
  }

  /* 正面：左立体书封 + 右书籍详情 */
  &__front {
    display: grid;
    grid-template-columns: 112px 1fr;
    column-gap: 1.35rem;
    align-items: stretch;
    padding: 1.35rem 1.45rem;
  }

  &__book-frame {
    position: relative;
    align-self: center;
    width: 108px;
    aspect-ratio: 2 / 3;
    transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &__cover {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    border-radius: 3px 6px 6px 3px;
    overflow: hidden;
    background: linear-gradient(145deg, #6b5344, #3d2f28);
    box-shadow:
      -2px 4px 12px rgba(0, 0, 0, 0.18),
      0 1px 3px rgba(0, 0, 0, 0.12);

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
  }

  /* 拟真精装书脊压痕高光 */
  &__spine {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      90deg,
      rgba(255, 255, 255, 0.28) 0%,
      rgba(255, 255, 255, 0.08) 3%,
      rgba(0, 0, 0, 0.24) 5.5%,
      rgba(255, 255, 255, 0.16) 8.5%,
      transparent 16%
    );
  }

  /* 拟真书页厚度侧边 */
  &__pages {
    position: absolute;
    top: 3px;
    bottom: 3px;
    right: -4px;
    width: 6px;
    z-index: 1;
    border-radius: 0 3px 3px 0;
    background: repeating-linear-gradient(
      90deg,
      #f5f1e8 0px,
      #e2ddd2 1px,
      #f7f4ec 2px
    );
    box-shadow: 1px 2px 5px rgba(0, 0, 0, 0.14);
  }

  &__fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    color: #f4ecdc;
    font-family: Georgia, 'Songti SC', serif;
    font-size: 2.1rem;
    font-weight: 700;
  }

  &__info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    font-size: 0.72rem;
    color: var(--va-c-text-light);
  }

  &__idx {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    color: #b0793a;
  }

  &__title {
    margin: 0.35rem 0 0.2rem;
    font-size: 1.16rem;
    font-weight: 750;
    line-height: 1.35;

    a {
      color: var(--va-c-text);
      text-decoration: none;
      &:hover { color: #b0793a; }
    }
  }

  &__author {
    margin: 0 0 0.45rem;
    color: var(--va-c-text-light);
    font-size: 0.76rem;
  }

  &__desc {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.83rem;
    line-height: 1.68;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__actions {
    margin-top: auto;
    padding-top: 0.7rem;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.45rem;
  }

  &__btn-flip {
    padding: 0.26rem 0.62rem;
    border-radius: 0.45rem;
    color: var(--va-c-text-light);
    font-size: 0.74rem;
    transition: background-color 0.18s ease, color 0.18s ease;

    &:hover {
      background: var(--va-c-bg-soft);
      color: #b0793a;
    }
  }

  &__btn-read {
    padding: 0.26rem 0.68rem;
    border-radius: 0.45rem;
    background: rgba(176, 121, 58, 0.12);
    color: #b0793a;
    font-size: 0.74rem;
    font-weight: 650;
    text-decoration: none;
    transition: all 0.18s ease;

    &:hover {
      background: #b0793a;
      color: #fff;
    }
  }

  /* 背面：手札摘录 */
  &__back {
    transform: rotateY(180deg);
    display: flex;
    flex-direction: column;
    padding: 1.35rem 1.5rem;
    background: var(--va-c-bg-soft);
    border-color: rgba(176, 121, 58, 0.32);
  }

  &__quote-mark {
    position: absolute;
    right: 1rem;
    top: 0.2rem;
    font-family: Georgia, serif;
    font-size: 4.5rem;
    line-height: 1;
    color: rgba(176, 121, 58, 0.12);
    pointer-events: none;
  }

  &__back-top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--va-c-divider);
  }

  &__back-heading {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  &__tag {
    flex-shrink: 0;
    padding: 0.14rem 0.5rem;
    border-radius: 0.35rem;
    background: rgba(176, 121, 58, 0.14);
    color: #b0793a;
    font-size: 0.7rem;
    font-weight: 700;
  }

  &__back-book {
    font-size: 0.82rem;
    font-weight: 650;
    color: var(--va-c-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__summary {
    position: relative;
    z-index: 1;
    flex: 1;
    margin: 0.75rem 0;
    color: var(--va-c-text);
    font-size: 0.85rem;
    line-height: 1.78;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  &__back-footer {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--va-c-divider);
  }

  &__stat {
    font-size: 0.72rem;
    color: var(--va-c-text-light);
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.34rem 0.82rem;
    border-radius: 0.48rem;
    background: #b0793a;
    color: #fff !important;
    font-size: 0.75rem;
    font-weight: 600;
    text-decoration: none;
    transition: opacity 0.18s ease;

    &:hover { opacity: 0.9; }
  }
}

.book-shelf__empty {
  padding: 3rem 1rem;
  text-align: center;
  color: var(--va-c-text-light);
  font-size: 0.875rem;
}

@media (max-width: 560px) {
  .book-card {
    min-height: 270px;

    &__front {
      grid-template-columns: 88px 1fr;
      column-gap: 1rem;
      padding: 1.15rem;
    }

    &__book-frame {
      width: 84px;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .book-card__inner,
  .book-card__book-frame {
    transition: none;
  }
}
</style>

<style lang="scss">
html.dark .book-shelf-wrap {
  .book-card__idx,
  .book-card__title a:hover,
  .book-card__btn-flip:hover,
  .book-card__btn-read,
  .book-card__tag {
    color: #e5b074;
  }

  .book-card__btn-read:hover {
    color: #1a1a1d;
    background: #e5b074;
  }
}
</style>
