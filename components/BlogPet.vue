<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { loadKnowledgeGraph, normalizeArticlePath, resolveLiveRoutePath } from '../composables/useKnowledgeGraph'
import { petLines } from '../data/pet-lines'
import type { PetCompanionEntry, PetRecommendation } from '../data/pet-companion'
import type { PetPose } from './PetModel.vue'

type Point = { x: number, y: number }
type FloatParticle = { id: number, text: string, x: number }
type CompanionModule = typeof import('../data/pet-companion')

const route = useRoute()
const router = useRouter()
const stage = ref<HTMLElement>()
const pet = ref<HTMLElement>()
const handle = ref<HTMLButtonElement>()
const renderer = shallowRef<Component>()
const open = ref(false)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const pose = ref<PetPose>('idle')
const focus = ref<Point>({ x: 0, y: 0 })
const position = ref<Point>({ x: 0, y: 1 })
const dragTilt = ref(0)
const message = ref('')
const activeRec = ref<PetRecommendation | null>(null)
const soundEnabled = ref(true)
const particles = ref<FloatParticle[]>([])
const bubbleHovered = ref(false)

let companionMod: CompanionModule | null = null
let companionPromise: Promise<CompanionModule | null> | null = null
let previousLine = ''
let bubbleTimer: number
let poseTimer: number
let sleepTimer: number
let entryGreetTimer: number
let particleId = 0
let frame = 0
let scrollFrame = 0
let compact: MediaQueryList
let motion: MediaQueryList
let gesture: { id: number, origin: Point, offset: Point, lastX: number } | undefined
let moved = false
let rubDistance = 0
let lastRubPoint: Point | undefined
let lastRubAt = 0
let audioCtx: AudioContext | undefined

// Article reading state
let currentArticleKey = ''
let announcedStages = new Set<'open' | 'mid' | 'end'>()
let spokenHookMatches = new Set<string>()
let lastAutoSpeakAt = 0

const IDLE_SLEEP_MS = 45_000

const normalizedPath = computed(() => normalizeArticlePath(route.path))
const isArticleRoute = computed(() => /^\/(posts|essays|books|fresh)\/.+/.test(normalizedPath.value))
const graphLinkTarget = computed(() =>
  isArticleRoute.value
    ? { path: '/graph/', query: { node: normalizedPath.value } }
    : '/graph/',
)

const recTarget = computed(() => {
  const rec = activeRec.value
  if (!rec) return null
  const livePath = resolveLiveRoutePath(router, rec.path, rec.draft)
  return {
    to: livePath ?? { path: '/graph/', query: { node: rec.path } },
    label: livePath ? `下一篇：${rec.title} ↗` : `星图查看：${rec.title} ↗`,
    reason: rec.reason,
  }
})

const dockStyle = computed(() => {
  const x = position.value.x * 100
  const y = position.value.y * 100
  return { left: `${x}%`, top: `${y}%`, transform: `translate(${-x}%, ${-y}%)` }
})

const actionLabel = computed(() => {
  if (!open.value) return '唤醒小猫海苔'
  if (status.value === 'error') return '小猫加载失败，点击重试'
  if (status.value === 'loading') return '正在唤醒海苔'
  if (isArticleRoute.value) return '单击听海苔伴读当前章节、双击蹦跳、轻抚撸猫、拖动可挪动海苔'
  return '单击说话、双击蹦跳、轻抚撸猫、拖动可挪动海苔'
})

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const storageKey = () => `alive:pet:${compact.matches ? 'mobile' : 'desktop'}`

function save() {
  localStorage.setItem(storageKey(), JSON.stringify({
    position: position.value,
    open: open.value,
    sound: soundEnabled.value,
  }))
}

async function ensureCompanionMod(): Promise<CompanionModule | null> {
  if (companionMod) return companionMod
  if (!companionPromise) {
    companionPromise = import('../data/pet-companion')
      .then((m) => {
        companionMod = m
        return m
      })
      .catch(() => null)
  }
  return companionPromise
}

/** Synthesize a soft, lightweight Web Audio cat chirp/purr without external assets. */
function playCatSound(kind: 'meow' | 'purr' | 'happy') {
  if (!soundEnabled.value) return
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return
    audioCtx ??= new AudioCtor()
    if (audioCtx.state === 'suspended') void audioCtx.resume()

    const now = audioCtx.currentTime
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.connect(gain)
    gain.connect(audioCtx.destination)

    if (kind === 'purr') {
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(140, now)
      osc.frequency.exponentialRampToValueAtTime(185, now + 0.14)
      osc.frequency.exponentialRampToValueAtTime(130, now + 0.28)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.04, now + 0.06)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
      osc.start(now)
      osc.stop(now + 0.29)
    }
    else if (kind === 'happy') {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(560, now)
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.12)
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.24)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.06, now + 0.04)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
      osc.start(now)
      osc.stop(now + 0.26)
    }
    else {
      osc.type = 'sine'
      osc.frequency.setValueAtTime(640, now)
      osc.frequency.exponentialRampToValueAtTime(790, now + 0.08)
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.24)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.05, now + 0.04)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
      osc.start(now)
      osc.stop(now + 0.26)
    }
  }
  catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

function spawnParticle(text: string) {
  const id = ++particleId
  const x = 22 + Math.round(Math.random() * 56)
  particles.value = [...particles.value.slice(-5), { id, text, x }]
  window.setTimeout(() => {
    particles.value = particles.value.filter(p => p.id !== id)
  }, 1100)
}

function scheduleSleep() {
  window.clearTimeout(sleepTimer)
  if (!open.value) return
  sleepTimer = window.setTimeout(() => {
    if (pose.value === 'idle' && !gesture && !bubbleHovered.value) {
      pose.value = 'sleep'
      message.value = ''
      activeRec.value = null
    }
  }, IDLE_SLEEP_MS)
}

async function load() {
  status.value = 'loading'
  try {
    renderer.value = (await import('./PetModel.vue')).default
  }
  catch {
    status.value = 'error'
  }
}

function scheduleBubbleHide(delayMs: number) {
  window.clearTimeout(bubbleTimer)
  bubbleTimer = window.setTimeout(() => {
    if (bubbleHovered.value) return
    message.value = ''
    activeRec.value = null
  }, delayMs)
}

function quiet() {
  window.clearTimeout(bubbleTimer)
  window.clearTimeout(poseTimer)
  window.clearTimeout(entryGreetTimer)
  message.value = ''
  activeRec.value = null
  if (pose.value !== 'sleep') pose.value = 'idle'
}

function setOpen(value: boolean) {
  if (value === open.value) return
  quiet()
  open.value = value
  if (value) {
    pose.value = 'idle'
    void load()
    scheduleSleep()
  }
  else {
    window.clearTimeout(sleepTimer)
  }
}

function restore() {
  const saved = JSON.parse(localStorage.getItem(storageKey()) || '{}')
  position.value = saved.position ?? { x: 0, y: 1 }
  if (typeof saved.sound === 'boolean') soundEnabled.value = saved.sound
  setOpen(saved.open ?? !compact.matches)
}

function tuckAway() {
  setOpen(false)
  save()
  handle.value?.focus({ preventScroll: true })
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value
  save()
  if (soundEnabled.value) {
    playCatSound('meow')
    spawnParticle('♪')
  }
}

function speak(
  group: string[],
  nextPose: PetPose = 'tap',
  durationMs = 1000,
  recommendation: PetRecommendation | null = null,
  bubbleMs?: number,
) {
  if (!group.length) return
  const choices = group.length > 1 ? group.filter(line => line !== previousLine) : group
  previousLine = choices[Math.floor(Math.random() * choices.length)]
  window.clearTimeout(bubbleTimer)
  window.clearTimeout(poseTimer)
  message.value = previousLine
  activeRec.value = recommendation
  pose.value = nextPose
  poseTimer = window.setTimeout(() => { pose.value = 'idle' }, durationMs)
  const stayMs = bubbleMs ?? (recommendation ? 7800 : 5200)
  scheduleBubbleHide(stayMs)
  scheduleSleep()
}

function feedFish() {
  playCatSound('happy')
  spawnParticle('🐟')
  window.setTimeout(() => spawnParticle('♡'), 180)
  speak(petLines.feed, 'excited', 1400)
}

/** Measure article reading progress (0..1) and active heading in viewport. */
function inspectReadingContext(): { progress: number, activeHeading: string, title: string, headings: string[], firstPara: string } {
  const md = document.querySelector<HTMLElement>('.yun-main article.markdown-body')
  const h1Text = document.querySelector<HTMLElement>('.yun-page-header h1, .post-title, h1')?.textContent?.trim() || ''

  if (!md) {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
    return {
      progress: clamp(window.scrollY / maxScroll, 0, 1),
      activeHeading: '',
      title: h1Text,
      headings: [],
      firstPara: '',
    }
  }

  const rect = md.getBoundingClientRect()
  const readableSpan = Math.max(1, rect.height - window.innerHeight * 0.45)
  const scrolledInto = window.innerHeight * 0.35 - rect.top
  const progress = clamp(scrolledInto / readableSpan, 0, 1)

  const headingEls = Array.from(md.querySelectorAll<HTMLElement>('h2, h3'))
  const headings = headingEls.map(el => el.textContent?.replace(/^#\s*/, '').trim() || '').filter(Boolean)

  let activeHeading = ''
  const cutoffY = window.innerHeight * 0.46
  for (let i = 0; i < headingEls.length; i++) {
    const hRect = headingEls[i].getBoundingClientRect()
    if (hRect.top <= cutoffY)
      activeHeading = headings[i] || activeHeading
  }
  if (!activeHeading && headings.length && progress > 0.12)
    activeHeading = headings[0]

  const firstPara = md.querySelector('p')?.textContent?.trim() || ''
  return { progress, activeHeading, title: h1Text, headings, firstPara }
}

async function resolveCompanionEntry(ctx?: { title: string, headings: string[], firstPara: string }): Promise<PetCompanionEntry | null> {
  if (!isArticleRoute.value) return null
  const mod = await ensureCompanionMod()
  if (!mod) return null

  const exact = mod.petCompanionMap[normalizedPath.value]
  if (exact) {
    // In production SSG, if the curated primary recommendation is a draft, prefer a live neighbor if available
    if (exact.recommendation && !resolveLiveRoutePath(router, exact.recommendation.path, exact.recommendation.draft)) {
      const kg = await loadKnowledgeGraph()
      const art = kg?.articles.find(a => a.id === normalizedPath.value)
      const liveRec = art?.recommendations.find(r => Boolean(resolveLiveRoutePath(router, r.path, r.draft)))
      if (liveRec) {
        return {
          ...exact,
          recommendation: {
            path: liveRec.path,
            title: liveRec.title,
            reason: liveRec.reason,
            draft: liveRec.draft,
          },
        }
      }
    }
    return exact
  }

  const snapshot = ctx ?? inspectReadingContext()
  const fallback = mod.buildRuntimeFallbackCompanion(snapshot.title, snapshot.headings, snapshot.firstPara)
  const kg = await loadKnowledgeGraph()
  const kgArt = kg?.articles.find(a => a.id === normalizedPath.value)
  const kgRec = kgArt?.recommendations.find(r => Boolean(resolveLiveRoutePath(router, r.path, r.draft))) || kgArt?.recommendations[0]
  if (kgRec) {
    fallback.recommendation = {
      path: kgRec.path,
      title: kgRec.title,
      reason: kgRec.reason,
      draft: kgRec.draft,
    }
  }
  return fallback
}

function findMatchingHook(entry: PetCompanionEntry, activeHeading: string) {
  if (!activeHeading || !entry.sectionHooks?.length) return null
  const norm = activeHeading.toLowerCase()
  return entry.sectionHooks.find(h => norm.includes(h.match.toLowerCase()) || h.match.toLowerCase().includes(norm.slice(0, 6))) || null
}

async function speakArticleCompanion(mode: 'auto-open' | 'auto-mid' | 'auto-end' | 'click') {
  const ctx = inspectReadingContext()
  const entry = await resolveCompanionEntry(ctx)
  if (!entry) return false

  const hook = findMatchingHook(entry, ctx.activeHeading)

  if (mode === 'auto-open') {
    if (!open.value || pose.value === 'sleep') return false
    announcedStages.add('open')
    lastAutoSpeakAt = Date.now()
    speak(entry.opening, 'tap', 900, null, 5800)
    return true
  }

  if (mode === 'auto-mid') {
    if (!open.value || pose.value === 'sleep') return false
    announcedStages.add('mid')
    lastAutoSpeakAt = Date.now()
    if (hook && !spokenHookMatches.has(hook.match)) {
      spokenHookMatches.add(hook.match)
      speak([hook.line], 'tap', 950, null, 6200)
    }
    else {
      speak(entry.mid.length ? entry.mid : entry.opening, 'tap', 950, null, 5800)
    }
    return true
  }

  if (mode === 'auto-end') {
    if (!open.value || pose.value === 'sleep') return false
    announcedStages.add('end')
    lastAutoSpeakAt = Date.now()
    speak(entry.end.length ? entry.end : entry.mid, 'excited', 1100, entry.recommendation ?? null, 8500)
    return true
  }

  // Click interaction: pick stage-appropriate lines cleanly
  window.clearTimeout(entryGreetTimer)
  lastAutoSpeakAt = Date.now()
  if (ctx.progress >= 0.78) {
    announcedStages.add('end')
    speak(entry.end.length ? entry.end : entry.mid, 'tap', 1000, entry.recommendation ?? null, 8200)
    return true
  }

  if (ctx.progress >= 0.22) {
    announcedStages.add('mid')
    if (hook && !spokenHookMatches.has(hook.match)) {
      spokenHookMatches.add(hook.match)
      speak([hook.line], 'tap', 950, null, 6400)
      return true
    }
    const pool = [...entry.mid, ...(hook ? [hook.line] : [])].filter(Boolean)
    speak(pool.length ? pool : entry.opening, 'tap', 950, null, 6000)
    return true
  }

  announcedStages.add('open')
  const earlyPool = [...entry.opening, ...(hook ? [hook.line] : [])]
  speak(earlyPool, 'tap', 950, null, 6000)
  return true
}

function handleArticleScroll() {
  if (!open.value || !isArticleRoute.value || pose.value === 'sleep' || gesture) return
  cancelAnimationFrame(scrollFrame)
  scrollFrame = requestAnimationFrame(async () => {
    const now = Date.now()
    if (now - lastAutoSpeakAt < 6500) return
    const ctx = inspectReadingContext()

    if (ctx.progress >= 0.82 && !announcedStages.has('end')) {
      await speakArticleCompanion('auto-end')
    }
    else if (ctx.progress >= 0.36 && ctx.progress < 0.78 && !announcedStages.has('mid')) {
      await speakArticleCompanion('auto-mid')
    }
  })
}

function greet(path: string) {
  window.clearTimeout(entryGreetTimer)
  const norm = normalizeArticlePath(path)

  if (norm !== currentArticleKey) {
    currentArticleKey = norm
    announcedStages = new Set()
    spokenHookMatches = new Set()
    lastAutoSpeakAt = 0
  }

  if (/^\/(posts|essays|books|fresh)\/.+/.test(norm)) {
    void ensureCompanionMod()
    if (open.value && pose.value !== 'sleep') {
      entryGreetTimer = window.setTimeout(() => {
        if (normalizeArticlePath(route.path) === norm && !announcedStages.has('open'))
          void speakArticleCompanion('auto-open')
      }, 720)
    }
    return
  }

  const section = norm.split('/')[1]
  if (section === 'essays' || section === 'posts' || section === 'fresh' || section === 'graph')
    speak(petLines[section], 'tap', 900)
  else
    quiet()
}

function greetCurrentSection(event: MouseEvent) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href="/essays/"], a[href="/posts/"], a[href="/fresh/"], a[href="/graph/"]')
  if (link?.pathname === route.path && link.target !== '_blank') greet(route.path)
}

function pickContextLines() {
  const hour = new Date().getHours()
  if (hour >= 0 && hour < 5 && Math.random() < 0.32) return petLines.night
  return petLines[normalizedPath.value.split('/')[1]] ?? petLines.home
}

async function interact(event: MouseEvent) {
  if (moved && event.detail) return
  if (!open.value) {
    setOpen(true)
    save()
  }
  else if (status.value === 'error') {
    void load()
  }

  if (pose.value === 'sleep') {
    playCatSound('meow')
    spawnParticle('✨')
    speak(petLines.wake, 'tap', 1000)
    return
  }

  playCatSound('meow')
  spawnParticle('🐾')

  if (isArticleRoute.value) {
    const handled = await speakArticleCompanion('click')
    if (handled) return
  }

  speak(pickContextLines(), 'tap', 950)
}

function handleDoubleClick() {
  if (!open.value || status.value !== 'ready') return
  playCatSound('happy')
  spawnParticle('★')
  window.setTimeout(() => spawnParticle('♡'), 160)
  speak(petLines.excited, 'excited', 1400)
}

/** Gentle hover petting: moving pointer across the cat triggers purring & hearts. */
function handleRub(event: PointerEvent) {
  if (!open.value || status.value !== 'ready' || gesture || event.pointerType === 'touch') return
  const now = performance.now()
  if (lastRubPoint) {
    const dist = Math.hypot(event.clientX - lastRubPoint.x, event.clientY - lastRubPoint.y)
    rubDistance += dist
  }
  lastRubPoint = { x: event.clientX, y: event.clientY }

  if (rubDistance > 160 && now - lastRubAt > 2600) {
    rubDistance = 0
    lastRubAt = now
    playCatSound('purr')
    spawnParticle('♡')
    window.setTimeout(() => spawnParticle('♪'), 220)
    speak(petLines.petting, 'pet', 1600)
  }
}

function resetRub() {
  rubDistance = 0
  lastRubPoint = undefined
}

function grab(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return
  const rect = pet.value!.getBoundingClientRect()
  gesture = {
    id: event.pointerId,
    origin: { x: event.clientX, y: event.clientY },
    offset: { x: event.clientX - rect.left, y: event.clientY - rect.top },
    lastX: event.clientX,
  }
  moved = false
  handle.value!.setPointerCapture(event.pointerId)
}

function drag(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  if (!moved) {
    if (Math.hypot(event.clientX - gesture.origin.x, event.clientY - gesture.origin.y) < 6) return
    moved = true
    window.clearTimeout(poseTimer)
    pose.value = 'drag'
    activeRec.value = null
    message.value = petLines.drag[Math.floor(Math.random() * petLines.drag.length)]
  }
  const vx = event.clientX - gesture.lastX
  gesture.lastX = event.clientX
  dragTilt.value = clamp(vx / 14, -1, 1)

  const bounds = stage.value!.getBoundingClientRect()
  position.value = {
    x: clamp((event.clientX - gesture.offset.x - bounds.left) / (bounds.width - pet.value!.offsetWidth), 0, 1),
    y: clamp((event.clientY - gesture.offset.y - bounds.top) / (bounds.height - pet.value!.offsetHeight), 0, 1),
  }
}

function release(event: PointerEvent) {
  if (gesture?.id !== event.pointerId) return
  gesture = undefined
  dragTilt.value = 0
  if (moved) {
    pose.value = 'idle'
    scheduleBubbleHide(2200)
    save()
    scheduleSleep()
  }
}

function nudge(event: KeyboardEvent) {
  const step: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }
  const delta = step[event.key]
  if (!delta) return
  event.preventDefault()
  position.value = { x: clamp(position.value.x + delta.x * 0.05, 0, 1), y: clamp(position.value.y + delta.y * 0.05, 0, 1) }
  save()
  scheduleSleep()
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

function onBubbleEnter() {
  bubbleHovered.value = true
  window.clearTimeout(bubbleTimer)
}

function onBubbleLeave() {
  bubbleHovered.value = false
  if (message.value)
    scheduleBubbleHide(activeRec.value ? 4200 : 2800)
}

function goGraph() {
  void router.push(graphLinkTarget.value)
}

watch(() => route.path, async (newPath) => {
  await nextTick()
  greet(newPath)
})

onMounted(() => {
  compact = matchMedia('(max-width: 640px)')
  motion = matchMedia('(prefers-reduced-motion: no-preference)')
  restore()
  greet(route.path)
  document.addEventListener('click', greetCurrentSection, true)
  compact.addEventListener('change', restore)
  window.addEventListener('pointermove', look, { passive: true })
  window.addEventListener('scroll', handleArticleScroll, { passive: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', greetCurrentSection, true)
  quiet()
  window.clearTimeout(sleepTimer)
  cancelAnimationFrame(frame)
  cancelAnimationFrame(scrollFrame)
  compact.removeEventListener('change', restore)
  window.removeEventListener('pointermove', look)
  window.removeEventListener('scroll', handleArticleScroll)
  void audioCtx?.close()
})
</script>

<template>
  <Teleport to="body">
    <div ref="stage" class="pet-stage">
      <aside
        ref="pet"
        class="blog-pet"
        :class="{
          'is-open': open,
          'is-dragging': pose === 'drag',
          'is-excited': pose === 'excited',
          'is-sleeping': pose === 'sleep',
        }"
        :style="dockStyle"
        aria-label="博客小猫海苔"
      >
        <button
          ref="handle"
          class="pet-handle"
          type="button"
          :aria-label="actionLabel"
          :title="actionLabel"
          @click="interact"
          @dblclick="handleDoubleClick"
          @pointerdown="grab"
          @pointermove="(e) => { drag(e); handleRub(e) }"
          @pointerleave="resetRub"
          @lostpointercapture="release"
          @pointerup="release"
          @pointercancel="release"
          @keydown="nudge"
        >
          <component
            :is="renderer"
            v-if="open && renderer && status !== 'error'"
            :pose="pose"
            :focus="focus"
            :tilt="dragTilt"
            class="pet-model"
            @ready="status = 'ready'"
            @error="status = 'error'"
          />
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

        <!-- 漂浮互动粒子 & 打盹 zZz -->
        <div class="pet-particles" aria-hidden="true">
          <span
            v-for="p in particles"
            :key="p.id"
            class="pet-particle"
            :style="{ left: `${p.x}%` }"
          >
            {{ p.text }}
          </span>
          <span v-if="pose === 'sleep'" class="pet-zzz">zZz</span>
        </div>

        <div v-if="open" class="pet-tools">
          <button
            type="button"
            :title="isArticleRoute ? '在知识星图查看本文联结' : '打开全站知识星图'"
            :aria-label="isArticleRoute ? '在知识星图查看本文联结' : '打开全站知识星图'"
            @click.stop="goGraph"
          >
            ✦
          </button>
          <button type="button" title="喂小鱼干" aria-label="喂海苔小鱼干" @click.stop="feedFish">🐟</button>
          <button
            type="button"
            :title="soundEnabled ? '关闭海苔音效' : '开启海苔音效'"
            :aria-label="soundEnabled ? '关闭海苔音效' : '开启海苔音效'"
            @click.stop="toggleSound"
          >
            {{ soundEnabled ? '🔊' : '🔇' }}
          </button>
          <a href="https://ezrii.itch.io/live2d-little-cat-model" target="_blank" rel="noopener" title="Little Cat · Ezri" aria-label="查看小猫模型作者 Ezri 的作品页">©</a>
          <button type="button" title="收起海苔" aria-label="收起海苔" @click.stop="tuckAway">−</button>
        </div>

        <div
          v-if="message"
          class="pet-bubble"
          role="status"
          :class="{
            'is-below': position.y < 0.5,
            'align-right': position.x > 0.5,
            'has-action': Boolean(recTarget),
          }"
          @pointerenter="onBubbleEnter"
          @pointerleave="onBubbleLeave"
        >
          <p class="pet-bubble__text">{{ message }}</p>
          <RouterLink
            v-if="recTarget"
            :to="recTarget.to"
            :title="recTarget.reason"
            class="pet-bubble__rec"
          >
            {{ recTarget.label }}
          </RouterLink>
        </div>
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
.blog-pet { position: absolute; width: 44px; height: 44px; color: var(--pet-ink); pointer-events: auto; transition: filter 0.25s ease; }
.blog-pet.is-open { width: min(152px, 32vw, 28vh); height: min(152px, 32vw, 28vh); }
.blog-pet.is-excited .pet-handle { animation: pet-hop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) 2; }
.blog-pet.is-dragging .pet-handle { cursor: grabbing; transform: scale(1.04); }
.pet-handle { display: grid; place-items: center; width: 100%; height: 100%; padding: 0; overflow: hidden; border-radius: 22%; border: 0; background: none; color: inherit; cursor: grab; touch-action: none; user-select: none; -webkit-tap-highlight-color: transparent; transition: transform 0.22s ease; }
.pet-model { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.pet-paw, .pet-tools > *, .pet-retry { background: var(--pet-paper); color: var(--pet-ink); border: 1px solid var(--pet-edge); box-shadow: 0 2px 8px #241c3217; }
.pet-paw { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50% 50% 42% 42%; }
.pet-paw svg { width: 24px; height: 24px; }
.pet-retry { position: absolute; bottom: 6%; padding: 2px 9px; border-radius: 1em; font-size: 12px; }
.pet-tools { position: absolute; top: -4px; right: -4px; display: flex; gap: 3px; transition: opacity 0.2s ease; }
.pet-tools > * { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border-radius: 50%; text-decoration: none; font: 12px/1 system-ui, sans-serif; cursor: pointer; transition: transform 0.15s ease; }
.pet-tools > *:hover { transform: scale(1.1); }
@media (hover: hover) {
  .pet-tools { opacity: 0; pointer-events: none; }
  .blog-pet:is(:hover, :focus-within) .pet-tools { opacity: 1; pointer-events: auto; }
}
.blog-pet :is(button, a):focus-visible { outline: 2px solid #ae72cd; outline-offset: 1px; }
.pet-particles { position: absolute; inset: 0; pointer-events: none; overflow: visible; }
.pet-particle {
  position: absolute;
  top: 12%;
  font-size: 16px;
  color: #f472b6;
  animation: pet-float 1.05s ease-out forwards;
}
.pet-zzz {
  position: absolute;
  top: 4%;
  right: 12%;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--pet-ink);
  opacity: 0.75;
  animation: pet-zzz 2.4s ease-in-out infinite;
}
.pet-bubble {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  width: max-content;
  max-width: min(238px, 72vw);
  margin: 0;
  padding: 9px 13px;
  border: 1px solid var(--pet-edge);
  border-radius: 12px 12px 12px 3px;
  background: var(--pet-paper);
  color: var(--pet-ink);
  box-shadow: 0 4px 16px #2115291a;
  font-size: 12.5px;
  line-height: 1.58;
  pointer-events: none;
}
.pet-bubble.has-action {
  pointer-events: auto;
}
.pet-bubble.is-below { bottom: auto; top: calc(100% + 4px); }
.pet-bubble.align-right { left: auto; right: 0; }
.pet-bubble__text { margin: 0; }
.pet-bubble__rec {
  display: inline-flex;
  align-items: center;
  margin-top: 6px;
  padding: 4px 9px;
  border-radius: 999px;
  background: color-mix(in srgb, #8b7be0 16%, transparent);
  color: #7c6ae6;
  font-size: 11.5px;
  font-weight: 650;
  text-decoration: none;
  line-height: 1.35;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.pet-bubble__rec:hover {
  background: #7c6ae6;
  color: #fff;
}
:global(html.dark .pet-bubble__rec) {
  color: #c4b5fd;
  background: rgba(139, 123, 224, 0.24);
}
:global(html.dark .pet-bubble__rec:hover) {
  background: #8b7be0;
  color: #fff;
}

@keyframes pet-hop {
  0%, 100% { transform: translateY(0); }
  45% { transform: translateY(-10px) scale(1.03); }
}
@keyframes pet-float {
  0% { opacity: 0; transform: translate(-50%, 6px) scale(0.7); }
  25% { opacity: 1; transform: translate(-50%, -8px) scale(1.1); }
  100% { opacity: 0; transform: translate(-50%, -34px) scale(0.95); }
}
@keyframes pet-zzz {
  0%, 100% { opacity: 0.35; transform: translate(0, 2px) scale(0.92); }
  50% { opacity: 0.9; transform: translate(4px, -6px) scale(1.08); }
}
@media print { .pet-stage { display: none; } }
</style>
