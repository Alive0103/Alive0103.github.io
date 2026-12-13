<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePortfolio } from '../composables/usePortfolio'
import { projectCategories, projectsData } from '../data/projects'
import type { ProjectCategory } from '../data/projects'

const portfolio = usePortfolio()
const activeCategory = ref<'ALL' | ProjectCategory>('ALL')
const spotlight = ref<Record<string, { x: number, y: number }>>({})

const filtered = computed(() =>
  activeCategory.value === 'ALL'
    ? projectsData
    : projectsData.filter(p => p.category === activeCategory.value),
)

function countFor(cat: 'ALL' | ProjectCategory) {
  if (cat === 'ALL') return projectsData.length
  return projectsData.filter(p => p.category === cat).length
}

function handleMove(id: string, e: MouseEvent) {
  const el = e.currentTarget as HTMLElement
  if (!el) return
  const rect = el.getBoundingClientRect()
  spotlight.value[id] = {
    x: Math.round(e.clientX - rect.left),
    y: Math.round(e.clientY - rect.top),
  }
}
</script>

<template>
  <div class="project-gallery">
    <!-- 顶部极简筛选栏 + 剧场视图切换 -->
    <div class="project-gallery__bar">
      <div class="project-gallery__tabs" role="group" aria-label="项目分类">
        <button
          v-for="cat in projectCategories"
          :key="cat.id"
          type="button"
          :aria-pressed="activeCategory === cat.id"
          @click="activeCategory = cat.id"
        >
          <span>{{ cat.label }}</span>
          <span class="project-gallery__count">{{ countFor(cat.id) }}</span>
        </button>
      </div>

      <button
        type="button"
        class="project-gallery__theater-btn"
        @click="portfolio.open()"
      >
        <span aria-hidden="true">✦</span> 开启折页剧场视图
      </button>
    </div>

    <!-- 光标聚光灯 Bento 网格 -->
    <div :key="activeCategory" class="project-gallery__grid">
      <article
        v-for="(project, idx) in filtered"
        :key="project.id"
        class="proj-card"
        :class="{ 'proj-card--wide': activeCategory === 'ALL' && idx === 0 }"
        :style="{
          '--proj-accent': project.accent,
          '--spot-x': spotlight[project.id] ? `${spotlight[project.id].x}px` : '50%',
          '--spot-y': spotlight[project.id] ? `${spotlight[project.id].y}px` : '0%',
          'animationDelay': `${idx * 0.04}s`,
        }"
        @mousemove="handleMove(project.id, $event)"
      >
        <div class="proj-card__glow" aria-hidden="true" />

        <div class="proj-card__top">
          <div class="proj-card__meta">
            <span class="proj-card__index">{{ project.index }}</span>
            <span class="proj-card__cat">
              <span class="proj-card__dot" />
              {{ project.categoryLabel }}
            </span>
          </div>
          <span class="proj-card__emoji" aria-hidden="true">{{ project.emoji }}</span>
        </div>

        <div class="proj-card__body">
          <h2 class="proj-card__title">
            <a :href="project.githubUrl" target="_blank" rel="noopener noreferrer">
              {{ project.name }}
            </a>
          </h2>
          <p class="proj-card__sub">{{ project.enSubtitle }}</p>
          <p class="proj-card__desc">{{ project.description }}</p>
        </div>

        <div class="proj-card__footer">
          <div class="proj-card__tags">
            <span v-for="tag in project.tags" :key="tag" class="proj-card__tag">
              {{ tag }}
            </span>
          </div>

          <div class="proj-card__actions">
            <a
              v-if="project.showcaseUrl"
              :href="project.showcaseUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="proj-card__link proj-card__link--ghost"
            >
              预览 ↗
            </a>
            <a
              :href="project.githubUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="proj-card__link"
              :aria-label="`在 GitHub 查看 ${project.name}`"
            >
              <span>GitHub</span>
              <span class="proj-card__arrow" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped lang="scss">
.project-gallery {
  button {
    cursor: pointer;
    font: inherit;
    border: none;
    background: transparent;
  }

  &__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--va-c-divider);
  }

  &__tabs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;

    button {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.38rem;
      padding: 0.65rem 0.85rem;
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

  &__count {
    font-size: 0.72rem;
    opacity: 0.65;
    font-variant-numeric: tabular-nums;
  }

  &__theater-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.38rem;
    margin-bottom: 0.35rem;
    padding: 0.38rem 0.85rem;
    border: 1px solid var(--va-c-divider) !important;
    border-radius: 999px;
    background: var(--va-c-bg-soft) !important;
    color: var(--va-c-text);
    font-size: 0.78rem;
    font-weight: 600;
    transition: all 0.22s ease;

    &:hover {
      border-color: var(--va-c-primary) !important;
      color: var(--va-c-primary);
      transform: translateY(-1px);
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.25rem;
  }
}

.proj-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 1.45rem 1.5rem;
  border: 1px solid var(--va-c-divider);
  border-radius: 1rem;
  background: var(--va-c-bg-light);
  overflow: hidden;
  animation: proj-rise 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.26s ease, box-shadow 0.26s ease;

  &--wide {
    grid-column: span 2;
  }

  &:hover {
    transform: translateY(-4px);
    border-color: color-mix(in srgb, var(--proj-accent) 55%, var(--va-c-divider));
    box-shadow: 0 14px 32px rgba(15, 23, 42, 0.08);

    .proj-card__glow { opacity: 1; }
    .proj-card__arrow { transform: translate(2px, -2px); }
    .proj-card__emoji { transform: scale(1.12) rotate(-4deg); }
  }

  &__glow {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.3s ease;
    background: radial-gradient(
      340px circle at var(--spot-x) var(--spot-y),
      color-mix(in srgb, var(--proj-accent) 14%, transparent),
      transparent 75%
    );
  }

  &__top,
  &__body,
  &__footer {
    position: relative;
    z-index: 1;
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.9rem;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.72rem;
    color: var(--va-c-text-light);
  }

  &__index {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    letter-spacing: 0.06em;
    opacity: 0.75;
  }

  &__cat {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.14rem 0.52rem;
    border-radius: 999px;
    background: var(--va-c-bg-soft);
    font-weight: 600;
  }

  &__dot {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: var(--proj-accent);
  }

  &__emoji {
    font-size: 1.35rem;
    line-height: 1;
    transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  &__title {
    margin: 0;
    font-size: 1.22rem;
    font-weight: 750;
    line-height: 1.3;

    a {
      color: var(--va-c-text);
      text-decoration: none;
      transition: color 0.2s ease;

      &:hover {
        color: var(--proj-accent);
      }
    }
  }

  &__sub {
    margin: 0.25rem 0 0.65rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    color: var(--va-c-text-light);
    opacity: 0.8;
  }

  &__desc {
    margin: 0;
    color: var(--va-c-text-light);
    font-size: 0.86rem;
    line-height: 1.72;
  }

  &__footer {
    margin-top: auto;
    padding-top: 1rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  &__tag {
    padding: 0.14rem 0.48rem;
    border-radius: 0.35rem;
    background: var(--va-c-bg-soft);
    color: var(--va-c-text-light);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.68rem;
    font-weight: 500;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin-left: auto;
  }

  &__link {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    padding: 0.3rem 0.7rem;
    border-radius: 0.48rem;
    background: color-mix(in srgb, var(--proj-accent) 12%, transparent);
    color: var(--proj-accent);
    font-size: 0.75rem;
    font-weight: 650;
    text-decoration: none;
    transition: all 0.2s ease;

    &:hover {
      background: var(--proj-accent);
      color: #fff;
    }

    &--ghost {
      background: var(--va-c-bg-soft);
      color: var(--va-c-text-light);

      &:hover {
        background: var(--va-c-divider);
        color: var(--va-c-text);
      }
    }
  }

  &__arrow {
    display: inline-block;
    transition: transform 0.2s ease;
  }
}

@keyframes proj-rise {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 1024px) {
  .project-gallery__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .project-gallery__grid {
    grid-template-columns: 1fr;
  }

  .proj-card--wide {
    grid-column: span 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .proj-card { animation: none; }
}
</style>
