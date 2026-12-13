<template>
  <div>
    <!-- Toggle button (top-right hamburger → X) -->
    <button
      ref="toggleRef"
      class="portfolio-toggle"
      :class="{ 'portfolio-toggle--open': isOpen, 'portfolio-toggle--closing': closingMorph }"
      type="button"
      :aria-label="isOpen ? 'Close portfolio' : 'Open portfolio'"
      :aria-expanded="isOpen"
      aria-controls="portfolio-dialog"
      @click="toggle"
    >
      <span class="portfolio-toggle__line" />
      <span class="portfolio-toggle__line" />
      <span class="portfolio-toggle__line" />
    </button>

    <!-- Portfolio root (full-screen fixed) -->
    <Transition name="portfolio-root">
      <div v-if="isOpen" ref="panelRef" class="portfolio__root" :class="{ 'portfolio__root--closing': closing }">
        <!-- Backdrop -->
        <div class="portfolio__backdrop" aria-hidden="true" @click="toggle" />

        <!-- Animated sheets (page-turn effect from right edge) -->
        <div class="portfolio__sheets" aria-hidden="true">
          <div
            v-for="(_, i) in 3"
            :key="i"
            class="portfolio__sheet"
            :class="`portfolio__sheet--${['orchid', 'botanical', 'paper'][i]}`"
            :style="{ animationDelay: `${i * 0.1}s` }"
          />
        </div>

        <!-- Panel (full-screen within padding) -->
        <div
          id="portfolio-dialog"
          class="portfolio__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="portfolio-title"
        >
          <!-- Title & Category Filter Row -->
          <div class="portfolio__header-bar">
            <div class="portfolio__title-copy">
              <p class="portfolio__title-meta mono-caps">
                Portfolio Archive / {{ String(filteredProjects.length).padStart(2, '0') }} of {{ String(projectsData.length).padStart(2, '0') }} entries
              </p>
              <div class="portfolio__title-main">
                <h2 id="portfolio-title" class="portfolio__title">Works</h2>
                <span class="portfolio__afu-guide" aria-hidden="true">🌱</span>
              </div>
            </div>

            <div class="portfolio__filters" role="group" aria-label="项目分类筛选">
              <button
                v-for="cat in projectCategories"
                :key="cat.id"
                type="button"
                class="portfolio__filter-btn mono-caps"
                :class="{ 'is-active': activeCategory === cat.id }"
                :aria-pressed="activeCategory === cat.id"
                @click="activeCategory = cat.id"
              >
                <span>{{ cat.label }}</span>
                <span class="portfolio__filter-count">{{ countByCategory(cat.id) }}</span>
              </button>
            </div>
          </div>

          <!-- Body with scroll -->
          <div ref="bodyShellRef" class="portfolio__body-shell">
            <div ref="bodyRef" class="portfolio__body">
              <div :key="activeCategory" class="portfolio__grid">
                <div
                  v-for="(project, i) in filteredProjects"
                  :key="project.id"
                  class="portfolio__card"
                  :style="{
                    animationDelay: `${0.02 + i * 0.035}s`,
                    '--card-accent': project.accent,
                  }"
                >
                  <div class="portfolio__card-surface">
                    <!-- Card top bar -->
                    <div class="portfolio__card-top">
                      <span class="portfolio__card-index mono-caps">
                        {{ project.index }} · {{ project.categoryLabel }}
                      </span>
                      <span class="portfolio__card-dot" :style="{ background: project.accent }" />
                    </div>

                    <!-- Card paper body -->
                    <div class="portfolio__card-paper">
                      <div class="portfolio__card-rule" aria-hidden="true" />

                      <div class="portfolio__card-heading">
                        <h3 class="portfolio__card-name">{{ project.name }}</h3>
                        <p class="portfolio__card-sub mono">{{ project.enSubtitle }}</p>
                      </div>

                      <p class="portfolio__card-desc">{{ project.description }}</p>

                      <!-- Tags with slash separators -->
                      <div class="portfolio__card-tags">
                        <template v-for="(tag, ti) in project.tags" :key="tag">
                          <span class="portfolio__card-tag mono">{{ tag }}</span>
                          <span v-if="ti < project.tags.length - 1" class="portfolio__tag-sep">/</span>
                        </template>
                      </div>

                      <!-- Links -->
                      <div class="portfolio__card-links">
                        <a
                          :href="project.githubUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="portfolio__link"
                        >
                          <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
                          <span>GitHub</span>
                          <svg class="portfolio__link-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="7" y1="17" x2="17" y2="7" /><polyline points="7 7 17 7 17 17" /></svg>
                        </a>

                        <a
                          v-if="project.showcaseUrl"
                          :href="project.showcaseUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="portfolio__link"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" /></svg>
                          <span>Live</span>
                          <svg class="portfolio__link-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="7" y1="17" x2="17" y2="7" /><polyline points="7 7 17 7 17 17" /></svg>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Footer (outside scroll) -->
          <div class="portfolio__footer mono">
            <div class="portfolio__footer-left">
              <span class="portfolio__sprout" aria-hidden="true">
                <svg viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="1.2">
                  <path class="sprout-stem" d="M9 14.25C8.9 10.9 9.08 8.05 9.45 5.8" />
                  <path class="sprout-leaf-left" d="M8.9 10.8C6.1 10.65 4.55 9.25 4.2 7.05C6.45 7.15 8.15 8.25 8.9 10.8Z" />
                  <path class="sprout-leaf-right" d="M9.15 8.7C10.05 6.35 11.65 5.25 13.75 5.35C13.35 7.6 11.8 8.75 9.15 8.7Z" />
                </svg>
              </span>
              <span>every work carries a flower's name</span>
            </div>

            <button type="button" class="portfolio__archive-jump mono-caps" @click="goToProjectsPage">
              浏览完整项目页 /projects ↗
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePortfolio } from '../../composables/usePortfolio'
import { projectCategories, projectsData } from '../../data/projects'
import type { ProjectCategory } from '../../data/projects'

const portfolio = usePortfolio()
const router = useRouter()
const isOpen = portfolio.isOpen
const closing = portfolio.closing
const closingMorph = ref(false)
const activeCategory = ref<'ALL' | ProjectCategory>('ALL')

const toggleRef = ref<HTMLButtonElement>()
const panelRef = ref<HTMLDivElement>()
const bodyRef = ref<HTMLDivElement>()
const bodyShellRef = ref<HTMLDivElement>()
const previousFocus = ref<HTMLElement | null>(null)
let closingTimer: ReturnType<typeof setTimeout> | null = null

const filteredProjects = computed(() =>
  activeCategory.value === 'ALL'
    ? projectsData
    : projectsData.filter(p => p.category === activeCategory.value),
)

function countByCategory(cat: 'ALL' | ProjectCategory) {
  if (cat === 'ALL') return projectsData.length
  return projectsData.filter(p => p.category === cat).length
}

function toggle() {
  if (!isOpen.value) {
    previousFocus.value = document.activeElement as HTMLElement
    portfolio.open()
    return
  }

  const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches
  if (!isTouch) {
    closingMorph.value = true
    if (closingTimer !== null) clearTimeout(closingTimer)
    closingTimer = setTimeout(() => {
      closingMorph.value = false
      closingTimer = null
    }, 440)
  }
  else {
    closingMorph.value = false
  }

  portfolio.close()

  if (previousFocus.value) {
    setTimeout(() => previousFocus.value?.focus(), 600)
  }
}

function goToProjectsPage() {
  toggle()
  setTimeout(() => {
    void router.push('/projects/')
  }, 320)
}

watch(isOpen, (val) => {
  document.body.style.overflow = val ? 'hidden' : ''
})

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isOpen.value) toggle()
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})
</script>

<style scoped>
.portfolio__root {
  --font-display: 'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  position: fixed;
  inset: 0;
  z-index: 10000;
  padding: clamp(52px, 4.5vw, 68px) clamp(20px, 4.5vw, 68px) clamp(18px, 3vw, 38px);
  isolation: isolate;
}

.portfolio-root-enter-active { transition: opacity 0.2s ease-out; }
.portfolio-root-leave-active { transition: opacity 0.55s ease-in; }
.portfolio-root-enter-from,
.portfolio-root-leave-to { opacity: 0; }

.portfolio__backdrop {
  position: absolute;
  inset: 0;
  background: transparent;
  z-index: 0;
}

/* Animated sheets (page-turn effect from right edge) */
.portfolio__sheets {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 1;
}

.portfolio__sheet {
  position: absolute;
  right: 0;
  top: 0;
  width: 100vw;
  height: 100vh;
  height: 100svh;
  transform-origin: right top;
  animation: sheetIn 0.35s ease-in-out both;
  will-change: transform;
}

.portfolio__sheet--orchid { background: #3b344c; }
.portfolio__sheet--botanical { background: #87978e; animation-delay: 0.1s !important; }
.portfolio__sheet--paper { background: #f0ece3; animation-delay: 0.2s !important; }

@keyframes sheetIn {
  from { transform: rotate(90deg); }
  to { transform: rotate(0deg); }
}

@keyframes sheetOut {
  from { transform: rotate(0deg); }
  to { transform: rotate(-90deg); }
}

.portfolio__root--closing .portfolio__sheet { animation: sheetOut 0.3s ease-in both; }
.portfolio__root--closing .portfolio__sheet--paper { animation-delay: 0s !important; }
.portfolio__root--closing .portfolio__sheet--botanical { animation-delay: 0.08s !important; }
.portfolio__root--closing .portfolio__sheet--orchid { animation-delay: 0.16s !important; }
.portfolio__root--closing .portfolio__card { animation: cardOut 0.2s ease-in both; }

@keyframes cardOut {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-8px); }
}

.portfolio__root--closing .portfolio__header-bar,
.portfolio__root--closing .portfolio__footer {
  animation: fadeOutQuick 0.15s ease-in both;
}

@keyframes fadeOutQuick { to { opacity: 0; } }

.portfolio__panel {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  max-height: calc(100vh - clamp(84px, 9vw, 120px));
  max-height: calc(100svh - clamp(84px, 9vw, 120px));
  display: flex;
  flex-direction: column;
}

/* Toggle button (hamburger ↔ X) */
.portfolio-toggle {
  position: fixed;
  right: clamp(20px, 4vw, 56px);
  top: 24px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  z-index: 10001;
}

.portfolio-toggle__line {
  position: absolute;
  left: 8px;
  display: block;
  height: 1.5px;
  border-radius: 1px;
  background: rgba(244, 236, 220, 0.45);
  transform-origin: center;
  transition:
    width 0.42s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.22s ease,
    background 0.28s ease,
    transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.portfolio-toggle__line:nth-child(1) { top: 14.75px; width: 14px; }
.portfolio-toggle__line:nth-child(2) { top: 21.25px; width: 24px; }
.portfolio-toggle__line:nth-child(3) { top: 27.75px; width: 10px; }

@media (hover: hover) {
  .portfolio-toggle:not(.portfolio-toggle--open):hover .portfolio-toggle__line {
    background: var(--color-fg, #F4ECDC);
  }
  .portfolio-toggle:not(.portfolio-toggle--open):hover .portfolio-toggle__line:nth-child(1) { width: 24px; }
  .portfolio-toggle:not(.portfolio-toggle--open):hover .portfolio-toggle__line:nth-child(2) {
    width: 20px;
    transform: translateX(4px);
    transition-delay: 0.05s;
  }
  .portfolio-toggle:not(.portfolio-toggle--open):hover .portfolio-toggle__line:nth-child(3) {
    width: 16px;
    transform: translateX(8px);
    transition-delay: 0.1s;
  }
  .portfolio-toggle--open:hover .portfolio-toggle__line {
    background: rgba(11, 10, 30, 0.75);
  }
}

.portfolio-toggle--open .portfolio-toggle__line {
  width: 24px;
  background: rgba(11, 10, 30, 0.48);
}
.portfolio-toggle--open .portfolio-toggle__line:nth-child(1) { transform: translate(2px, 6.5px) rotate(45deg); }
.portfolio-toggle--open .portfolio-toggle__line:nth-child(2) { opacity: 0; transform: translateX(2px) scaleX(0.35); }
.portfolio-toggle--open .portfolio-toggle__line:nth-child(3) { transform: translate(2px, -6.5px) rotate(-45deg); }
.portfolio-toggle--closing .portfolio-toggle__line { background: rgba(11, 10, 30, 0.42); }

/* Header & Filter bar */
.portfolio__header-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px 24px;
  margin: 0 0 18px;
  padding-right: 44px;
  flex: 0 0 auto;
  z-index: 2;
}

.portfolio__title-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.portfolio__title-main {
  display: flex;
  align-items: flex-end;
  min-height: 46px;
}

.portfolio__title-meta {
  margin: 0;
  color: rgba(21, 20, 39, 0.52);
  font-size: 10px;
  letter-spacing: 0.14em;
  line-height: 1;
}

.portfolio__title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: clamp(32px, 3vw, 40px);
  letter-spacing: -0.025em;
  line-height: 0.98;
  color: #151427;
  margin: 0;
}

.portfolio__afu-guide {
  margin-left: 8px;
  font-size: 25px;
  line-height: 42px;
  transform: rotate(3deg);
}

.portfolio__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.portfolio__filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border: 1px solid rgba(21, 20, 39, 0.18);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.35);
  color: rgba(21, 20, 39, 0.72);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.portfolio__filter-btn:hover {
  border-color: #1F3A8A;
  color: #151427;
  background: rgba(255, 255, 255, 0.65);
}

.portfolio__filter-btn.is-active {
  background: #1F3A8A;
  border-color: #1F3A8A;
  color: #F4ECDC;
  box-shadow: 2px 2px 0 rgba(21, 20, 39, 0.2);
}

.portfolio__filter-count {
  font-size: 10px;
  opacity: 0.72;
}

/* Body & Scroll */
.portfolio__body-shell {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
}

.portfolio__body {
  position: relative;
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  margin-inline: -10px;
  padding: 6px 10px 16px;
  scrollbar-width: thin;
  scrollbar-color: rgba(21, 20, 39, 0.18) transparent;
}

.portfolio__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: stretch;
  gap: clamp(16px, 2vw, 26px);
}

.portfolio__card {
  position: relative;
  min-width: 0;
  min-height: 340px;
  display: flex;
  animation: cardIn 0.32s ease-out both;
}

@keyframes cardIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.portfolio__card-surface {
  position: relative;
  width: 100%;
  min-height: 100%;
  padding: 12px;
  display: flex;
  flex-direction: column;
  background: #1F3A8A;
  border-radius: 12px;
  box-shadow: 3px 4px 0 rgba(21, 20, 39, 0.16);
  overflow: hidden;
  transition:
    transform 0.28s cubic-bezier(0.16, 1, 0.3, 1),
    background-color 0.28s ease,
    box-shadow 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}

@media (hover: hover) {
  .portfolio__card:hover .portfolio__card-surface {
    transform: translate(-3px, -3px);
    background: var(--card-accent, #6B5CE7);
    box-shadow: 7px 8px 0 rgba(21, 20, 39, 0.26);
  }
}

.portfolio__card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
  padding: 0 4px 8px;
}

.portfolio__card-index {
  color: #F4ECDC;
  font-size: 10px;
  letter-spacing: 0.08em;
}

.portfolio__card-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  box-shadow: 0 0 0 2px rgba(244, 236, 220, 0.25);
}

.portfolio__card-paper {
  position: relative;
  flex: 1;
  padding: clamp(18px, 2vw, 24px);
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: #f0ece3;
  color: #151427;
  border-radius: 6px;
  overflow: hidden;
}

.portfolio__card-paper::before {
  content: '';
  position: absolute;
  right: -3px;
  top: 0;
  width: 72px;
  height: 88px;
  background-image: radial-gradient(circle, rgba(245, 180, 97, 0.72) 1.25px, transparent 1.4px);
  background-size: 7px 7px;
  opacity: 0.4;
  pointer-events: none;
}

.portfolio__card-paper > * { position: relative; z-index: 1; }

.portfolio__card-rule {
  width: 36px;
  height: 2px;
  background: #151427;
  margin-bottom: 4px;
}

.portfolio__card-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.portfolio__card-name {
  font-family: var(--font-display);
  font-weight: 650;
  font-size: clamp(21px, 2vw, 28px);
  letter-spacing: -0.02em;
  color: #151427;
  margin: 0;
  line-height: 1.12;
}

.portfolio__card-sub {
  margin: 0;
  font-size: 10.5px;
  color: rgba(21, 20, 39, 0.52);
  letter-spacing: 0.02em;
}

.portfolio__card-desc {
  color: rgba(21, 20, 39, 0.76);
  font-size: 13.5px;
  line-height: 1.65;
  margin: 0;
  flex: 1;
}

.portfolio__card-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 4px;
  padding-top: 8px;
  border-top: 1px solid rgba(21, 20, 39, 0.14);
}

.portfolio__card-tag {
  font-size: 10px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: rgba(21, 20, 39, 0.68);
}

.portfolio__tag-sep {
  margin: 0 6px;
  color: #1F3A8A;
  opacity: 0.65;
  font-size: 10px;
}

.portfolio__card-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 4px;
}

.portfolio__link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #151427;
  text-decoration: none;
  transition: color 0.2s;
}

.portfolio__link-arrow {
  opacity: 0;
  transform: translate(-2px, 2px);
  transition: opacity 0.2s, transform 0.2s;
}

@media (hover: hover) {
  .portfolio__link:hover { color: #1F3A8A; }
  .portfolio__link:hover .portfolio__link-arrow {
    opacity: 1;
    transform: translate(1px, -1px);
  }
}

/* Footer */
.portfolio__footer {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  color: rgba(11, 10, 30, 0.45);
  font-size: 11px;
  flex-shrink: 0;
}

.portfolio__footer-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.portfolio__archive-jump {
  padding: 5px 10px;
  border: 1px solid rgba(21, 20, 39, 0.18);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.4);
  color: #151427;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.portfolio__archive-jump:hover {
  background: #151427;
  color: #F4ECDC;
}

.portfolio__sprout {
  width: 18px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #507c6d;
}

.portfolio__sprout svg { width: 18px; height: 16px; overflow: visible; }

.sprout-stem {
  stroke-dasharray: 10;
  stroke-dashoffset: 10;
  animation: sproutStem 0.5s 0.08s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.sprout-leaf-left, .sprout-leaf-right {
  opacity: 0;
  transform: scale(0.25) rotate(8deg);
  animation: sproutLeaf 0.48s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
.sprout-leaf-left { animation-delay: 0.28s; }
.sprout-leaf-right { animation-delay: 0.38s; }

@keyframes sproutStem { to { stroke-dashoffset: 0; } }
@keyframes sproutLeaf { to { opacity: 1; transform: scale(1) rotate(0deg); } }

@media (max-width: 1100px) {
  .portfolio__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 720px) {
  .portfolio__root { padding: 54px 14px 12px; }
  .portfolio__toggle { right: 14px; top: 12px; }
  .portfolio__grid { grid-template-columns: 1fr; }
  .portfolio__card { min-height: 290px; }
}

.mono-caps {
  font-family: var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.mono {
  font-family: var(--font-mono);
}
</style>
