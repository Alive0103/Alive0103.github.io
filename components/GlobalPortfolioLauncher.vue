<template>
  <!-- Button teleported into the live nav right group (right of search) -->
  <Teleport v-if="targetEl" :key="mountKey" :to="targetEl">
    <button
      class="fleur-nav-portfolio"
      type="button"
      title="作品集"
      aria-label="打开作品集动画展示"
      @click="portfolio.open()"
    >
      <!-- Sparkle grid icon: elegant 2×2 composition symbol -->
      <svg class="fleur-nav-portfolio__icon" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9" />
        <rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45" />
        <rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.7" />
        <!-- Subtle sparkle -->
        <circle cx="18" cy="6" r="1" fill="var(--seed-amber, #F5B461)" opacity="0.85" />
      </svg>
    </button>
  </Teleport>

  <!-- Mount the body teleport only when opened, after page hydration. -->
  <Teleport v-if="portfolio.isOpen.value" to="body">
    <PortfolioModal @close="portfolio.close()" />
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePortfolio } from '../composables/usePortfolio'
import PortfolioModal from './AboutFleur/PortfolioModal.vue'

const portfolio = usePortfolio()
const route = useRoute()
const targetEl = shallowRef<Element | null>(null)
const mountKey = ref(0)

let observer: MutationObserver | undefined

function syncTarget() {
  const el = document.querySelector('.yun-nav-menu .justify-end')
  if (el !== targetEl.value || (targetEl.value && !targetEl.value.isConnected)) {
    targetEl.value = el
    if (el) mountKey.value++
  }
}

watch(() => route.fullPath, async () => {
  await nextTick()
  syncTarget()
  window.setTimeout(syncTarget, 120)
})

onMounted(async () => {
  await nextTick()
  syncTarget()
  observer = new MutationObserver(() => {
    if (!targetEl.value || !targetEl.value.isConnected)
      syncTarget()
  })
  observer.observe(document.body, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<style scoped>
.fleur-nav-portfolio {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  margin-left: 4px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--va-c-text, inherit);
  font-family: inherit;
  cursor: pointer;
  transition: background-color 0.25s, transform 0.25s;
}
.fleur-nav-portfolio:hover {
  background: rgba(128, 128, 128, 0.14);
  transform: scale(1.08);
}
.fleur-nav-portfolio:active {
  transform: scale(0.95);
}

.fleur-nav-portfolio__icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  transition: color 0.25s;
}
.fleur-nav-portfolio:hover .fleur-nav-portfolio__icon {
  color: var(--seed-lavender, #8B7BE0);
}
</style>
