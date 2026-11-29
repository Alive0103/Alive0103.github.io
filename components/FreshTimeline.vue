<script setup lang="ts">
import type { Post } from 'valaxy'
import { usePageList, useValaxyI18n } from 'valaxy'
import { computed, ref } from 'vue'

type FreshPost = Post & {
  type?: 'daily' | 'weekly'
  description?: string
  highlights?: string[]
  topics?: string[]
  itemCount?: number
  periodStart?: string
  periodEnd?: string
}

const props = defineProps<{ folder: string }>()
const { $tO } = useValaxyI18n()
const pageList = usePageList()
const edition = ref('全部')
const topic = ref('全部领域')
const editions = ['全部', '日报', '周报']
const topics = ['全部领域', '大模型', '程序员', '科技', '客服与对话', '投资', '股票证券']
const formatDate = (value: string | Date) => new Date(value).toLocaleDateString('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
})

const items = computed(() => (pageList.value as FreshPost[])
  .filter(post => post.path?.startsWith(`/${props.folder}/`) && !post.path.endsWith('/') && !post.draft)
  .sort((a, b) => +new Date(b.date!) - +new Date(a.date!))
  .map(post => ({
    path: post.path!,
    title: $tO(post.title ?? ''),
    edition: post.type === 'weekly' ? '周报' : '日报',
    date: new Date(post.date!).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric' }),
    period: post.type === 'weekly' ? `${formatDate(post.periodStart!)} — ${formatDate(post.periodEnd!)}` : '',
    description: post.description,
    highlights: post.highlights ?? [],
    topics: post.topics ?? [],
    count: post.itemCount,
  })))

const filtered = computed(() => items.value.filter(item =>
  (edition.value === '全部' || item.edition === edition.value)
  && (topic.value === '全部领域' || item.topics.includes(topic.value)),
))
</script>

<template>
  <div class="fresh">
    <div class="fresh__toolbar">
      <div class="fresh__editions" role="group" aria-label="简报类型">
        <button
          v-for="label in editions" :key="label" type="button"
          :aria-pressed="edition === label" @click="edition = label"
        >
          {{ label }}
        </button>
      </div>
      <p>每日看热点 · 每周看趋势</p>
    </div>

    <div class="fresh__topics" role="group" aria-label="关注领域">
      <button
        v-for="label in topics" :key="label" type="button"
        :aria-pressed="topic === label" @click="topic = label"
      >
        {{ label }}
      </button>
    </div>

    <div class="fresh__issues" aria-live="polite">
      <article
        v-for="(item, index) in filtered" :key="item.path"
        class="fresh-issue" :class="{ 'fresh-issue--lead': index === 0 }"
      >
        <div class="fresh-issue__meta">
          <span class="fresh-issue__edition" :class="{ 'fresh-issue__edition--weekly': item.edition === '周报' }">
            {{ item.edition }}
          </span>
          <span>{{ item.period || item.date }}</span>
          <span v-if="item.count">{{ item.count }} 条要闻</span>
          <span v-if="index === 0" class="fresh-issue__latest">最近一期</span>
        </div>

        <h2><AppLink :to="item.path">{{ item.title }}</AppLink></h2>
        <p class="fresh-issue__intro">{{ item.description }}</p>
        <ul class="fresh-issue__headlines">
          <li v-for="headline in item.highlights.slice(0, 6)" :key="headline">{{ headline }}</li>
        </ul>

        <div class="fresh-issue__footer">
          <div class="fresh-issue__tags">
            <span v-for="label in item.topics" :key="label">{{ label }}</span>
          </div>
          <AppLink :to="item.path" class="fresh-issue__read" :aria-label="`阅读${item.title}`">
            阅读{{ item.edition }} <span aria-hidden="true">↗</span>
          </AppLink>
        </div>
      </article>
    </div>
    <p v-if="!filtered.length" class="fresh__empty">这个栏目还没有简报，先看看其他领域。</p>
  </div>
</template>

<style scoped lang="scss">
.fresh {
  button {
    cursor: pointer;
    font: inherit;
  }

  button:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--va-c-primary);
    outline-offset: 4px;
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--va-c-divider);

    p {
      color: var(--va-c-text-light);
      font-size: 0.75rem;
    }
  }

  &__editions,
  &__topics {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;

    button {
      padding: 0.375rem 0.875rem;
      border-radius: 0.25rem;
      color: var(--va-c-text-light);
      font-size: 0.8125rem;
    }

    button[aria-pressed='true'] {
      background: var(--va-c-bg-soft);
      color: var(--va-c-primary);
    }
  }

  &__editions button { font-weight: 600; }
  &__topics { padding: 1rem 0 1.5rem; }
  &__issues { display: grid; gap: 1.5rem; }
  &__empty { padding: 4rem 1rem; color: var(--va-c-text-light); text-align: center; }
}

.fresh-issue {
  padding: 1.75rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 0.75rem;
  background: var(--va-c-bg-light);

  &--lead { border-top: 3px solid var(--va-c-primary); }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    color: var(--va-c-text-light);
    font-size: 0.75rem;
  }

  &__edition {
    padding: 0.125rem 0.5rem;
    background: var(--va-c-bg-soft);
    color: var(--va-c-primary);
    font-weight: 600;

    &--weekly { color: var(--va-c-text); }
  }

  &__latest { margin-left: auto; color: var(--va-c-primary); }

  h2 {
    margin: 1rem 0 0.75rem;
    font-size: clamp(1.125rem, 2.5vw, 1.5rem);
    font-weight: 700;
    line-height: 1.5;
    text-wrap: balance;

    a { color: var(--va-c-text); }
    a:hover { color: var(--va-c-primary); }
  }

  &__intro {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.875rem;
    line-height: 1.9;
  }

  &__headlines {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem 2rem;
    margin: 1.25rem 0;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
    line-height: 1.7;

    li { padding-left: 0.875rem; border-left: 2px solid var(--va-c-divider); }
  }

  &__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--va-c-divider);
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    color: var(--va-c-text-light);
    font-size: 0.6875rem;
  }

  &__read { color: var(--va-c-primary); font-size: 0.8125rem; white-space: nowrap; }

  @media (max-width: 639px) {
    padding: 1.125rem;
    &__headlines { grid-template-columns: 1fr; }
    &__latest { margin-left: 0; }
  }
}

@media (max-width: 639px) {
  .fresh__toolbar p { display: none; }
}
</style>
