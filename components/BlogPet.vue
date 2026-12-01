<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Component } from 'vue'
import { useRoute } from 'vue-router'
import { petLines } from '../data/pet-lines'

type Point = { x: number, y: number }

const route = useRoute()
const stage = ref<HTMLElement>()
const pet = ref<HTMLElement>()
const handle = ref<HTMLButtonElement>()
const renderer = shallowRef<Component>()
const open = ref(false)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const pose = ref<'idle' | 'drag' | 'tap'>('idle')
const focus = ref<Point>({ x: 0, y: 0 })
const position = ref<Point>({ x: 0, y: 1 })
const message = ref('')
let previousLine = ''
let bubbleTimer: number
let poseTimer: number
let frame = 0
let compact: MediaQueryList
let motion: MediaQueryList
let gesture: { id: number, origin: Point, offset: Point } | undefined
let moved = false

const dockStyle = computed(() => {
  const x = position.value.x * 100
  const y = position.value.y * 100
  return { left: x + '%', top: y + '%', transform: `translate(${-x}%, ${-y}%)` }
})
const actionLabel = computed(() => {
  if (!open.value) return '唤醒小猫海苔'
  if (status.value === 'error') return '小猫加载失败，点击重试'
  if (status.value === 'loading') return '正在唤醒海苔'
  return '摸摸海苔，听它说句话。拖动或使用方向键可以挪动它。'
})
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const storageKey = () => `alive:pet:${compact.matches ? 'mobile' : 'desktop'}`

function save() {
  localStorage.setItem(storageKey(), JSON.stringify({ position: position.value, open: open.value }))
}

async function load() {
  status.value = 'loading'
  try {
    renderer.value = (await import('./PetModel.vue')).default
  } catch {
    status.value = 'error'
  }
}

function quiet() {
  window.clearTimeout(bubbleTimer)
  window.clearTimeout(poseTimer)
  message.value = ''
  pose.value = 'idle'
}

function setOpen(value: boolean) {
  if (value === open.value) return
  quiet()
  open.value = value
  if (value) void load()
}

function restore() {
  const saved = JSON.parse(localStorage.getItem(storageKey()) || '{}')
  position.value = saved.position ?? { x: 0, y: 1 }
  setOpen(saved.open ?? !compact.matches)
}

function tuckAway() {
  setOpen(false)
  save()
  handle.value?.focus({ preventScroll: true })
}

function speak(group: string[]) {
  const choices = group.length > 1 ? group.filter(line => line !== previousLine) : group
  previousLine = choices[Math.floor(Math.random() * choices.length)]
  quiet()
  message.value = previousLine
  pose.value = 'tap'
  poseTimer = window.setTimeout(() => { pose.value = 'idle' }, 800)
  bubbleTimer = window.setTimeout(() => { message.value = '' }, 5000)
}

function greet(path: string) {
  const section = path.split('/')[1]
  if (section === 'essays' || section === 'posts') speak(petLines[section])
  else quiet()
}

function greetCurrentSection(event: MouseEvent) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href="/essays/"], a[href="/posts/"]')
  if (link?.pathname === route.path && link.target !== '_blank') greet(route.path)
}

function interact(event: MouseEvent) {
  if (moved && event.detail) return
  if (!open.value) {
    setOpen(true)
    save()
  } else if (status.value === 'error') {
    void load()
  }
  speak(petLines[route.path.split('/')[1]] ?? petLines.home)
}

function grab(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const rect = pet.value!.getBoundingClientRect()
  gesture = { id: event.pointerId, origin: { x: event.clientX, y: event.clientY }, offset: { x: event.clientX - rect.left, y: event.clientY - rect.top } }
  moved = false
  handle.value!.setPointerCapture(event.pointerId)
}

function drag(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  if (!moved) {
    if (Math.hypot(event.clientX - gesture.origin.x, event.clientY - gesture.origin.y) < 6) return
    moved = true
    quiet()
    pose.value = 'drag'
  }
  const bounds = stage.value!.getBoundingClientRect()
  position.value = {
    x: clamp((event.clientX - gesture.offset.x - bounds.left) / (bounds.width - pet.value!.offsetWidth), 0, 1),
    y: clamp((event.clientY - gesture.offset.y - bounds.top) / (bounds.height - pet.value!.offsetHeight), 0, 1),
  }
}

function release(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  gesture = undefined
  if (moved) {
    pose.value = 'idle'
    save()
  }
}

function nudge(event: KeyboardEvent) {
  const step: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
  const delta = step[event.key]
  if (!delta) return
  event.preventDefault()
  position.value = { x: clamp(position.value.x + delta.x * 0.05, 0, 1), y: clamp(position.value.y + delta.y * 0.05, 0, 1) }
  save()
}

function look(event: PointerEvent) {
  if (!open.value || status.value !== 'ready' || gesture || !motion.matches || event.pointerType === 'touch') return
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const rect = pet.value!.getBoundingClientRect()
    focus.value = {
      x: clamp((event.clientX - rect.left - rect.width / 2) / 220, -1, 1),
      y: clamp((event.clientY - rect.top - rect.height / 2) / 220, -1, 1),
    }
  })
}

watch(() => route.path, greet)
onMounted(() => {
  compact = matchMedia('(max-width: 640px)')
  motion = matchMedia('(prefers-reduced-motion: no-preference)')
  restore()
  greet(route.path)
  document.addEventListener('click', greetCurrentSection, true)
  compact.addEventListener('change', restore)
  window.addEventListener('pointermove', look, { passive: true })
})
onBeforeUnmount(() => {
  document.removeEventListener('click', greetCurrentSection, true)
  quiet()
  cancelAnimationFrame(frame)
  compact.removeEventListener('change', restore)
  window.removeEventListener('pointermove', look)
})
</script>

<template>
  <Teleport to="body">
    <div ref="stage" class="pet-stage">
      <aside ref="pet" class="blog-pet" :class="{ 'is-open': open, 'is-dragging': pose === 'drag' }" :style="dockStyle" aria-label="博客小猫海苔">
        <button ref="handle" class="pet-handle" type="button" :aria-label="actionLabel" :title="actionLabel"
          @click="interact" @pointerdown="grab" @pointermove="drag" @lostpointercapture="release" @pointerup="release" @pointercancel="release" @keydown="nudge">
          <component :is="renderer" v-if="open && renderer && status !== 'error'" :pose="pose" :focus="focus" class="pet-model" @ready="status = 'ready'" @error="status = 'error'" />
          <span v-if="!open || status !== 'ready'" class="pet-paw" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="currentColor">
              <ellipse cx="6" cy="13" rx="3" ry="4" transform="rotate(-22 6 13)" />
              <ellipse cx="12" cy="8" rx="3" ry="4.2" transform="rotate(-9 12 8)" />
              <ellipse cx="20" cy="8" rx="3" ry="4.2" transform="rotate(9 20 8)" />
              <ellipse cx="26" cy="13" rx="3" ry="4" transform="rotate(22 26 13)" />
              <path d="M7 23c0-2 2-3.5 4-6.2 1.7-2.3 2.8-3.4 5-3.4s3.3 1.1 5 3.4c2 2.7 4 4.2 4 6.2 0 2.6-2 4-4.3 4-1.7 0-3-1-4.7-1s-3 1-4.7 1C9 27 7 25.6 7 23Z" />
            </svg>
          </span>
          <span v-if="open && status === 'error'" class="pet-retry">点击重试</span>
        </button>
        <div v-if="open" class="pet-tools">
          <a href="https://ezrii.itch.io/live2d-little-cat-model" target="_blank" rel="noopener" title="Little Cat · Ezri" aria-label="查看小猫模型作者 Ezri 的作品页">©</a>
          <button type="button" title="收起海苔" aria-label="收起海苔" @click="tuckAway">−</button>
        </div>
        <p class="pet-bubble" role="status" :class="{ 'is-below': position.y < 0.5, 'align-right': position.x > 0.5 }">{{ message }}</p>
      </aside>
    </div>
  </Teleport>
</template>

<style scoped>
.pet-stage {
  --pet-ink: #493c55;
  --pet-paper: #fffaf4;
  --pet-edge: #d9c7d9;
  position: fixed;
  inset: calc(var(--yun-nav-height, 50px) + 10px) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  z-index: 8;
  pointer-events: none;
}
:global(html.dark .pet-stage), :global(html.fleur-route .pet-stage) { --pet-ink: #f4ecdc; --pet-paper: #2b263b; --pet-edge: #675b71; }
.blog-pet { position: absolute; width: 44px; height: 44px; color: var(--pet-ink); pointer-events: auto; }
.blog-pet.is-open { width: min(152px, 32vw, 28vh); height: min(152px, 32vw, 28vh); }
.pet-handle { display: grid; place-items: center; width: 100%; height: 100%; padding: 0; overflow: hidden; border-radius: 22%; border: 0; background: none; color: inherit; cursor: grab; touch-action: none; user-select: none; -webkit-tap-highlight-color: transparent; }
.is-dragging .pet-handle { cursor: grabbing; }
.pet-model { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.pet-paw, .pet-tools > *, .pet-retry { background: var(--pet-paper); color: var(--pet-ink); border: 1px solid var(--pet-edge); box-shadow: 0 2px 8px #241c3217; }
.pet-paw { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50% 50% 42% 42%; }
.pet-paw svg { width: 24px; height: 24px; }
.pet-retry { position: absolute; bottom: 6%; padding: 2px 9px; border-radius: 1em; font-size: 12px; }
.pet-tools { position: absolute; top: 0; right: 0; display: flex; gap: 3px; }
.pet-tools > * { display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border-radius: 50%; text-decoration: none; font: 16px/1 system-ui, sans-serif; cursor: pointer; }
@media (hover: hover) {
  .pet-tools { opacity: 0; pointer-events: none; }
  .blog-pet:is(:hover, :focus-within) .pet-tools { opacity: 1; pointer-events: auto; }
}
.blog-pet :is(button, a):focus-visible { outline: 2px solid #ae72cd; outline-offset: 1px; }
.pet-bubble { position: absolute; bottom: calc(100% + 4px); left: 0; width: max-content; max-width: min(175px, 60vw); margin: 0; padding: 9px 13px; border: 1px solid var(--pet-edge); border-radius: 12px 12px 12px 3px; background: var(--pet-paper); color: var(--pet-ink); box-shadow: 0 3px 12px #21152916; font-size: 13px; line-height: 1.55; pointer-events: none; }
.pet-bubble:empty { display: none; }
.pet-bubble.is-below { bottom: auto; top: calc(100% + 4px); }
.pet-bubble.align-right { left: auto; right: 0; }
@media print { .pet-stage { display: none; } }
</style>
