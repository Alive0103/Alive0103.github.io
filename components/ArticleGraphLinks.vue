<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  loadKnowledgeGraph,
  normalizeArticlePath,
  resolveLiveRoutePath,
} from '../composables/useKnowledgeGraph'
import type {
  GraphArticle,
  GraphCluster,
  GraphConcept,
  KnowledgeGraphData,
} from '../composables/useKnowledgeGraph'

const route = useRoute()
const router = useRouter()

const graphData = ref<KnowledgeGraphData | null>(null)
const targetEl = shallowRef<Element | null>(null)
const mountKey = ref(0)

let observer: MutationObserver | undefined

const currentPath = computed(() => normalizeArticlePath(route.path))

const isArticleRoute = computed(() => {
  const p = currentPath.value
  return /^\/(posts|essays|books|fresh)\/.+/.test(p)
})

const articleRecord = computed<GraphArticle | null>(() => {
  if (!graphData.value || !isArticleRoute.value)
    return null
  return graphData.value.articles.find(a => a.id === currentPath.value) || null
})

const clusterInfo = computed<GraphCluster | null>(() => {
  if (!graphData.value || !articleRecord.value)
    return null
  return graphData.value.clusters.find(c => c.id === articleRecord.value!.cluster) || null
})

const relatedConcepts = computed<{ concept: GraphConcept, reason: string }[]>(() => {
  const data = graphData.value
  const art = articleRecord.value
  if (!data || !art)
    return []
  const cMap = new Map(data.concepts.map(c => [c.id, c]))
  const items: { concept: GraphConcept, reason: string }[] = []
  for (const edge of data.edges) {
    if (edge.kind !== 'article-concept')
      continue
    if (edge.source !== art.id)
      continue
    const concept = cMap.get(edge.target)
    if (concept)
      items.push({ concept, reason: edge.reason })
  }
  return items
})

const relatedArticles = computed(() => {
  const data = graphData.value
  const art = articleRecord.value
  if (!data || !art)
    return []
  const aMap = new Map(data.articles.map(a => [a.id, a]))
  const items: { article: GraphArticle, relationLabel: string, reason: string, livePath: string | null }[] = []

  for (const edge of data.edges) {
    if (edge.kind !== 'article-article')
      continue
    if (edge.source !== art.id && edge.target !== art.id)
      continue
    const peerId = edge.source === art.id ? edge.target : edge.source
    const peer = aMap.get(peerId)
    if (!peer)
      continue
    items.push({
      article: peer,
      relationLabel: edge.relationLabel,
      reason: edge.reason,
      livePath: resolveLiveRoutePath(router, peer.path, peer.draft),
    })
  }

  // Prioritize live routes first, then higher degree peers
  items.sort((a, b) => Number(Boolean(b.livePath)) - Number(Boolean(a.livePath)) || b.article.degree - a.article.degree)
  return items.slice(0, 4)
})

const matchingTrails = computed(() => {
  const data = graphData.value
  const art = articleRecord.value
  if (!data || !art)
    return []
  const aMap = new Map(data.articles.map(a => [a.id, a]))
  return data.trails
    .filter(t => t.stops.includes(art.id))
    .map((t) => {
      const idx = t.stops.indexOf(art.id)
      const prevId = idx > 0 ? t.stops[idx - 1] : null
      const nextId = idx < t.stops.length - 1 ? t.stops[idx + 1] : null
      const prevArt = prevId ? aMap.get(prevId) || null : null
      const nextArt = nextId ? aMap.get(nextId) || null : null
      return {
        trail: t,
        index: idx,
        total: t.stops.length,
        prev: prevArt ? { article: prevArt, livePath: resolveLiveRoutePath(router, prevArt.path, prevArt.draft) } : null,
        next: nextArt ? { article: nextArt, livePath: resolveLiveRoutePath(router, nextArt.path, nextArt.draft) } : null,
      }
    })
})

function linkTargetFor(art: GraphArticle, livePath: string | null) {
  if (livePath)
    return livePath
  return { path: '/graph/', query: { node: art.path } }
}

function syncTarget() {
  if (!isArticleRoute.value) {
    targetEl.value = null
    return
  }
  const mdEl = document.querySelector('.yun-main article.markdown-body')
  const container = mdEl?.parentElement || null
  if (container !== targetEl.value || (targetEl.value && !targetEl.value.isConnected)) {
    targetEl.value = container
    if (container)
      mountKey.value++
  }
}

watch(() => route.fullPath, async () => {
  await nextTick()
  syncTarget()
  window.setTimeout(syncTarget, 140)
})

onMounted(async () => {
  graphData.value = await loadKnowledgeGraph()
  await nextTick()
  syncTarget()
  observer = new MutationObserver(() => {
    if (isArticleRoute.value && (!targetEl.value || !targetEl.value.isConnected))
      syncTarget()
  })
  observer.observe(document.body, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <Teleport v-if="targetEl && isArticleRoute && articleRecord" :key="mountKey" :to="targetEl">
    <section class="article-kg" aria-label="知识星图语义联结">
      <header class="article-kg__header">
        <div class="article-kg__title-wrap">
          <span
            v-if="clusterInfo"
            class="article-kg__cluster"
            :style="{ '--akg-col': clusterInfo.color }"
          >
            <i class="article-kg__dot" />
            {{ clusterInfo.name }}
          </span>
          <h2 class="article-kg__heading">✦ 知识星图联结</h2>
        </div>

        <AppLink
          :to="{ path: '/graph/', query: { node: articleRecord.id } }"
          class="article-kg__focus-btn"
        >
          在星图中聚焦本文 ↗
        </AppLink>
      </header>

      <!-- 核心概念母题 -->
      <div v-if="relatedConcepts.length" class="article-kg__concepts">
        <span class="article-kg__sublabel">关联母题</span>
        <div class="article-kg__chips">
          <AppLink
            v-for="item in relatedConcepts"
            :key="item.concept.id"
            :to="{ path: '/graph/', query: { node: item.concept.id } }"
            :title="item.reason"
            class="article-kg__chip"
          >
            <span>◆ {{ item.concept.title }}</span>
          </AppLink>
        </div>
      </div>

      <!-- 语义关联文章（附联结理由） -->
      <div v-if="relatedArticles.length" class="article-kg__grid">
        <AppLink
          v-for="item in relatedArticles"
          :key="item.article.id"
          :to="linkTargetFor(item.article, item.livePath)"
          class="article-kg__card"
        >
          <div class="article-kg__card-top">
            <span class="article-kg__rel">{{ item.relationLabel }}</span>
            <span class="article-kg__sec">
              {{ item.article.sectionLabel }}<template v-if="!item.livePath"> · 星图查看</template>
            </span>
          </div>
          <h3 class="article-kg__card-title">{{ item.article.title }}</h3>
          <p class="article-kg__card-reason">{{ item.reason }}</p>
        </AppLink>
      </div>

      <!-- 所属策展阅读路线 -->
      <div v-for="t in matchingTrails" :key="t.trail.id" class="article-kg__trail">
        <div class="article-kg__trail-meta">
          <span class="article-kg__trail-badge">
            策展路线 · {{ t.index + 1 }}/{{ t.total }}
          </span>
          <AppLink
            :to="{ path: '/graph/', query: { trail: t.trail.id, node: articleRecord.id } }"
            class="article-kg__trail-name"
          >
            {{ t.trail.title }} ↗
          </AppLink>
        </div>

        <div class="article-kg__trail-nav">
          <AppLink
            v-if="t.prev"
            :to="linkTargetFor(t.prev.article, t.prev.livePath)"
            class="article-kg__trail-step"
          >
            ← 上一站：{{ t.prev.article.title }}
          </AppLink>
          <span v-else class="article-kg__trail-end">路线起点</span>

          <AppLink
            v-if="t.next"
            :to="linkTargetFor(t.next.article, t.next.livePath)"
            class="article-kg__trail-step article-kg__trail-step--next"
          >
            下一站：{{ t.next.article.title }} →
          </AppLink>
          <span v-else class="article-kg__trail-end">路线终点</span>
        </div>
      </div>
    </section>
  </Teleport>
</template>

<style scoped lang="scss">
.article-kg {
  margin-top: 2.25rem;
  padding: 1.35rem 1.45rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 1rem;
  background: color-mix(in srgb, var(--va-c-bg-soft) 78%, var(--va-c-bg-light));
  text-align: left;

  &__header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  &__title-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.55rem;
  }

  &__cluster {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.16rem 0.6rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--akg-col, var(--va-c-primary)) 12%, transparent);
    color: var(--akg-col, var(--va-c-primary));
    font-size: 0.72rem;
    font-weight: 700;
  }

  &__dot {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: currentColor;
  }

  &__heading {
    margin: 0;
    font-size: 1rem;
    font-weight: 750;
    color: var(--va-c-text);
  }

  &__focus-btn {
    padding: 0.32rem 0.78rem;
    border: 1px solid color-mix(in srgb, var(--va-c-primary) 40%, var(--va-c-divider));
    border-radius: 999px;
    background: var(--va-c-bg-light);
    color: var(--va-c-primary);
    font-size: 0.76rem;
    font-weight: 650;
    text-decoration: none;
    transition: all 0.2s ease;

    &:hover {
      background: var(--va-c-primary);
      color: #fff;
      border-color: var(--va-c-primary);
    }
  }

  &__concepts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  &__sublabel {
    font-size: 0.73rem;
    font-weight: 650;
    color: var(--va-c-text-light);
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  &__chip {
    padding: 0.22rem 0.62rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 999px;
    background: var(--va-c-bg-light);
    color: var(--va-c-text);
    font-size: 0.75rem;
    font-weight: 600;
    text-decoration: none;
    transition: border-color 0.2s ease, color 0.2s ease;

    &:hover {
      border-color: var(--va-c-primary);
      color: var(--va-c-primary);
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  &__card {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
    padding: 0.85rem 0.95rem;
    border: 1px solid var(--va-c-divider);
    border-radius: 0.78rem;
    background: var(--va-c-bg-light);
    text-decoration: none;
    transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;

    &:hover {
      transform: translateY(-2px);
      border-color: color-mix(in srgb, var(--va-c-primary) 50%, var(--va-c-divider));
      box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06);
    }
  }

  &__card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.69rem;
  }

  &__rel {
    padding: 0.1rem 0.44rem;
    border-radius: 0.35rem;
    background: color-mix(in srgb, var(--va-c-primary) 12%, transparent);
    color: var(--va-c-primary);
    font-weight: 700;
  }

  &__sec {
    color: var(--va-c-text-light);
    opacity: 0.82;
  }

  &__card-title {
    margin: 0.1rem 0 0;
    font-size: 0.88rem;
    font-weight: 700;
    line-height: 1.4;
    color: var(--va-c-text);
  }

  &__card-reason {
    margin: 0;
    font-size: 0.76rem;
    line-height: 1.55;
    color: var(--va-c-text-light);
  }

  &__trail {
    margin-top: 0.9rem;
    padding: 0.75rem 0.95rem;
    border: 1px dashed var(--va-c-divider);
    border-radius: 0.72rem;
    background: var(--va-c-bg-light);
  }

  &__trail-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.45rem;
  }

  &__trail-badge {
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--va-c-primary);
  }

  &__trail-name {
    font-size: 0.8rem;
    font-weight: 700;
    color: var(--va-c-text);
    text-decoration: none;

    &:hover {
      color: var(--va-c-primary);
      text-decoration: underline;
    }
  }

  &__trail-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.75rem;
  }

  &__trail-step {
    color: var(--va-c-primary);
    font-weight: 600;
    text-decoration: none;

    &:hover { text-decoration: underline; }
    &--next { margin-left: auto; }
  }

  &__trail-end {
    color: var(--va-c-text-light);
    opacity: 0.65;
  }
}

@media (max-width: 640px) {
  .article-kg {
    padding: 1.05rem 1rem;

    &__grid {
      grid-template-columns: 1fr;
    }
  }
}
</style>
