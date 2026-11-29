<script setup lang="ts">
import type { GuestbookMessage } from '../composables/useGuestbookComments'
import { onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useGuestbookComments } from '../composables/useGuestbookComments'

defineProps<{ background?: string }>()

const commentRoot = useTemplateRef<HTMLElement>('commentRoot')
const paused = ref(false)
const tabHidden = ref(false)
const celebration = ref(0)
const celebrating = ref(false)
const announcement = ref('')
const colors = ['#82b3c6', '#f0c178', '#e3a4a1', '#a7bfa2', '#b6a6ce']
const particles = ref<{ x: string, y: string, turn: string, color: string, delay: string, left: string }[]>([])
let celebrationTimer: ReturnType<typeof setTimeout>

function celebrate() {
  announcement.value = '留言已送达，谢谢你留下的回声。'
  celebration.value++
  celebrating.value = true
  particles.value = Array.from({ length: 56 }, (_, index) => ({
    x: `${(index % 2 ? -1 : 1) * (80 + Math.random() * 440)}px`,
    y: `${-180 - Math.random() * 380}px`,
    turn: `${Math.random() * 1080 - 540}deg`,
    color: colors[index % colors.length],
    delay: `${Math.random() * 180}ms`,
    left: index % 2 ? '92%' : '8%',
  }))
  clearTimeout(celebrationTimer)
  celebrationTimer = setTimeout(() => { celebrating.value = false }, 2400)
}

const { messages, loaded } = useGuestbookComments(commentRoot, celebrate)
const lanes = ref<{ key: number, message: GuestbookMessage, delay: number }[]>([])
let sequence = 0
let cursor = 0

watch(messages, (items) => {
  cursor = Math.min(items.length, 6)
  lanes.value = items.slice(0, 6).map((message, index) => ({
    key: sequence++,
    message,
    delay: -(6 - index) * 2.6,
  }))
})

function nextMessage(lane: number) {
  lanes.value[lane] = {
    key: sequence++,
    message: messages.value[cursor++ % messages.value.length],
    delay: 0,
  }
}

function updateVisibility() {
  tabHidden.value = document.hidden
}

onMounted(() => {
  paused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  updateVisibility()
  document.addEventListener('visibilitychange', updateVisibility)
})

onUnmounted(() => {
  clearTimeout(celebrationTimer)
  document.removeEventListener('visibilitychange', updateVisibility)
})
</script>

<template>
  <div class="guestbook">
    <header class="guestbook__header">
      <p class="guestbook__eyebrow">HELLO, WORLD</p>
      <h1>世界很大，<span>很高兴在这里遇见你。</span></h1>
      <p class="guestbook__intro">把此刻的心情、远方的故事，或一句简单的你好，留在这里。</p>
    </header>

    <section
      class="world-board"
      :class="{ 'world-board--paused': paused || tabHidden }"
      aria-label="留言弹幕墙，完整留言可在下方阅读"
    >
      <img v-if="background" class="world-board__image" :src="background" alt="" fetchpriority="high">
      <div class="world-board__wash" />

      <div class="world-board__toolbar">
        <span class="world-board__label"><i /> 来自世界的回声</span>
        <button type="button" class="world-board__control" :aria-pressed="paused" @click="paused = !paused">
          <svg v-if="paused" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="m5 3 8 5-8 5z" />
          </svg>
          <svg v-else viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="4" y="3" width="3" height="10" rx="1" />
            <rect x="9" y="3" width="3" height="10" rx="1" />
          </svg>
          {{ paused ? '播放弹幕' : '暂停弹幕' }}
        </button>
      </div>

      <div class="world-board__watermark" aria-hidden="true">Hello,<br><em>world.</em></div>

      <div v-if="!messages.length" class="world-board__empty">
        <span>✳</span>
        <p>{{ loaded ? '这里的第一道回声，等你留下。' : '每一次路过，都值得留下一点什么。' }}</p>
        <a href="#leave-a-message">写下一句问候 ↗</a>
      </div>

      <div class="world-board__danmaku" aria-hidden="true">
        <div v-for="(lane, index) in lanes" :key="index" class="world-board__lane" :style="{ top: `${index * 16}%` }">
          <span
            :key="lane.key"
            class="world-board__message"
            :style="{ animationDelay: `${lane.delay}s`, '--message-color': colors[index % colors.length] }"
            @animationend="nextMessage(index)"
          >
            <i />
            <span class="world-board__nick">{{ lane.message.nick }}</span>
            <span class="world-board__text">{{ lane.message.text }}</span>
          </span>
        </div>
      </div>

      <div class="world-board__footer">
        <span>不同的生活，在这里短暂交汇。</span>
        <a href="#leave-a-message">我也留一句 <span aria-hidden="true">↗</span></a>
      </div>
    </section>

    <section id="leave-a-message" class="guestbook__comments" aria-labelledby="guestbook-title">
      <header class="guestbook__invitation">
        <div>
          <p class="guestbook__eyebrow">LEAVE A LITTLE TRACE</p>
          <h2 id="guestbook-title">写下一句问候。</h2>
        </div>
        <p>不必郑重其事，想到什么就写什么。</p>
      </header>
      <div class="guestbook-letter">
        <div class="guestbook-letter__heading">
          <span>TO <i /> 世界的某个角落</span>
          <svg class="guestbook-letter__stamp" viewBox="0 0 56 64" fill="none" aria-hidden="true">
            <rect x="5" y="5" width="46" height="54" rx="2" stroke="currentColor" stroke-dasharray="2 3" />
            <rect x="10" y="10" width="36" height="44" rx="1" stroke="currentColor" opacity="0.4" />
            <path d="M28 37s-10-5.7-10-11a5.4 5.4 0 0 1 10-2.7A5.4 5.4 0 0 1 38 26c0 5.3-10 11-10 11Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
            <path d="M22 45h12" stroke="currentColor" opacity="0.5" />
          </svg>
        </div>
        <div id="world-comments" ref="commentRoot" class="guestbook-letter__form" />
        <div class="guestbook-letter__footer">
          <span>邮箱不会公开，问候会被好好收藏。</span>
          <span aria-hidden="true">A NOTE TO THE WORLD</span>
        </div>
      </div>
      <p class="guestbook__announcement" role="status">{{ announcement }}</p>
    </section>

    <Teleport v-if="celebrating" to="body">
      <div :key="celebration" class="guestbook-confetti" aria-hidden="true">
        <i
          v-for="(particle, index) in particles"
          :key="index"
          :style="{
            '--x': particle.x,
            '--y': particle.y,
            '--turn': particle.turn,
            backgroundColor: particle.color,
            animationDelay: particle.delay,
            left: particle.left,
          }"
        />
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.guestbook {
  --guestbook-muted: var(--va-c-text-light);
  width: 100%;
  max-width: 1080px;
  margin: 0 auto;
  padding: 2rem 1.5rem 3rem;

  &__header {
    padding: 0 0 2rem;

    h1 {
      margin: 0.75rem 0;
      font-family: var(--va-font-serif);
      font-size: clamp(1.7rem, 3.4vw, 2.65rem);
      font-weight: 500;
      line-height: 1.6;
      letter-spacing: 0.035em;

      span { display: inline-block; }
    }
  }

  &__eyebrow {
    margin: 0;
    color: #7d9ca5;
    font-size: 0.625rem;
    font-weight: 600;
    letter-spacing: 0.23em;
  }

  &__intro,
  &__invitation > p {
    color: var(--guestbook-muted);
    font-size: 0.8125rem;
    line-height: 1.9;
  }

  &__intro { margin: 0; }

  &__comments {
    margin-top: 3.25rem;
    scroll-margin-top: 6rem;
  }

  &__invitation {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.75rem;

    h2 {
      margin: 0.5rem 0 0;
      font-family: var(--va-font-serif);
      font-size: 1.5rem;
      font-weight: 500;
    }

    > p { margin: 0; }
  }

  &__announcement {
    margin: 0.5rem 0 0;
    text-align: center;
    color: #7d9ca5;
    font-size: 0.8125rem;
  }
}

.guestbook-letter {
  --letter-line: rgb(125 156 165 / 16%);
  padding: 1.75rem 2rem 1.25rem;
  border: 1px solid var(--letter-line);
  border-radius: 1rem;
  background: var(--va-c-bg-light);
  box-shadow: 0 8px 36px rgb(65 92 100 / 3%);
  transition: border-color 0.2s;

  &:focus-within { border-color: #9eb8b2; }

  &__heading,
  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    color: var(--guestbook-muted);
  }

  &__heading {
    margin-bottom: 1.25rem;
    font-size: 0.75rem;

    > span { display: flex; align-items: center; gap: 0.75rem; }
    i { width: 1.5rem; height: 1px; background: #aabeb8; }
  }

  &__stamp { width: 42px; height: 48px; color: #8ea9a0; transform: rotate(7deg); }

  &__footer {
    margin-top: 1.25rem;
    font-size: 0.625rem;
    line-height: 1.8;

    > span:last-child { font-size: 0.5rem; letter-spacing: 0.16em; }
  }

  // 保留 Twikoo 的提交、验证和分页行为，只重排这里的书写界面。
  :deep(.tk-submit) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1.25rem 2rem;
  }

  :deep(.tk-submit > .tk-row:first-child),
  :deep(.tk-submit .tk-col) { display: contents; }

  :deep(.tk-avatar),
  :deep(.tk-row-actions-start),
  :deep(.tk-submit-action-icon),
  :deep(.tk-preview),
  :deep(.tk-footer),
  :deep(.tk-comments-title),
  :deep(.tk-comments-no),
  :deep(.tk-actions),
  :deep(.tk-action),
  :deep(.tk-extras),
  :deep(.tk-replies),
  :deep(.tk-meta-input__item:has(input[name="link"])) { display: none; }

  :deep(.tk-col > .tk-textarea) {
    grid-area: 1 / 1 / 2 / -1;
    padding-bottom: 1.5rem;
    border-bottom: 1px solid var(--letter-line);
  }

  :deep(.tk-textarea .tk-textarea__inner) {
    min-height: 9rem !important;
    padding: 0;
    border: 0;
    border-radius: 0;
    outline: none;
    background: transparent;
    box-shadow: none;
    color: var(--va-c-text);
    font-family: inherit;
    font-size: 0.875rem;
    line-height: 2;
    resize: vertical;
  }

  :deep(.tk-input__inner::placeholder) { color: var(--guestbook-muted); opacity: 0.6; }
  :deep(.tk-input__count) { right: 0; bottom: 0.5rem; color: var(--guestbook-muted); font-size: 0.625rem; opacity: 0.6; }

  :deep(.tk-meta-input) {
    grid-area: 2 / 1;
    display: flex;
    align-items: center;
    gap: 1.75rem;
    margin: 0;
  }

  :deep(.tk-meta-input__item) {
    flex: 1;
    min-width: 0;
    max-width: 15rem;
    margin: 0;
    border-bottom: 1px solid var(--letter-line);

    &:focus-within { border-color: #8ea9a0; }
  }

  :deep(.tk-input-group__prepend) {
    padding: 0 0.75rem 0 0;
    border: 0;
    background: transparent;
    color: var(--guestbook-muted);
    font-size: 0.75rem;
  }

  :deep(.tk-meta-input input) {
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    outline: none;
    background: transparent;
    box-shadow: none;
    color: var(--va-c-text);
    font-size: 0.8125rem;
  }

  :deep(.tk-row.actions) {
    grid-area: 2 / 2;
    align-items: center;
    margin: 0;
  }

  :deep(.tk-send) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    min-width: 6.25rem;
    height: 2.5rem;
    margin: 0;
    padding: 0 1.25rem;
    border: 0;
    border-radius: 2rem;
    background: #526c63;
    color: #fff;
    font-size: 0.8125rem;
    transition: background 0.2s, transform 0.2s;

    &::after { content: '↗'; }
    &:enabled:hover { background: #3e584e; transform: translateY(-1px); }
    &:disabled { background: #dce3df; color: #8b9c93; opacity: 1; }
  }

  :deep(button:focus-visible) { outline: 2px solid #8ea9a0; outline-offset: 4px; }

  :deep(.tk-comments-container) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 2rem;
    min-height: 0;

    &:has(> .tk-comment) { margin-top: 2rem; }
  }

  :deep(.tk-comment) {
    display: block;
    min-width: 0;
    margin: 0;
    padding: 1.25rem 0;
    border-top: 1px solid var(--letter-line);
  }

  :deep(.tk-main) { display: flex; flex-direction: column; width: 100%; min-width: 0; }
  :deep(.tk-main > .tk-row) { order: 2; margin-top: 0.75rem; }
  :deep(.tk-meta) { margin: 0; }
  :deep(.tk-nick) { color: var(--va-c-text); font-size: 0.75rem; font-weight: 500; }
  :deep(.tk-time) { color: var(--guestbook-muted); font-size: 0.625rem; }
  :deep(.tk-content) { order: 1; margin: 0; color: var(--va-c-text); font-size: 0.8125rem; line-height: 1.9; overflow-wrap: anywhere; }
  :deep(.tk-content p) { margin: 0; }
  :deep(.tk-comments-container > .tk-expand-wrap),
  :deep(.tk-comments-container > .tk-error) { grid-column: 1 / -1; }
  :deep(.tk-error) { margin-top: 1rem; border-radius: 0.75rem; font-size: 0.75rem; }
  :deep(.tk-expand) { padding: 0.75rem; border-radius: 0.5rem; color: #7d9c8e; font-size: 0.75rem; }
}

.world-board {
  position: relative;
  isolation: isolate;
  height: clamp(380px, 44vw, 480px);
  overflow: hidden;
  border: 1px solid rgb(125 156 165 / 18%);
  border-radius: 1.5rem;
  background:
    radial-gradient(ellipse at 76% 25%, #fff8e8 0%, transparent 45%),
    radial-gradient(ellipse at 15% 90%, #a4c3c0 0%, transparent 55%),
    linear-gradient(155deg, #dce8ee, #e8eee9 52%, #c2d7d7);
  color: #415c64;

  &__image,
  &__wash {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: -1;
  }

  &__image { object-fit: cover; }
  &__wash { background: linear-gradient(180deg, rgb(237 245 244 / 30%), transparent 35%, rgb(237 245 244 / 60%)); }

  &__toolbar,
  &__footer {
    position: absolute;
    right: 1.75rem;
    left: 1.75rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    z-index: 1;
  }

  &__toolbar { top: 1.5rem; }
  &__footer { bottom: 1.5rem; font-size: 0.6875rem; }

  &__label {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.6875rem;
    letter-spacing: 0.05em;
  }

  &__label i,
  &__message i {
    width: 6px;
    height: 6px;
    flex-shrink: 0;
    border-radius: 50%;
    background: #7d9e98;
  }

  &__control {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.45rem 0.7rem;
    border: 1px solid rgb(255 255 255 / 65%);
    border-radius: 2rem;
    background: rgb(255 255 255 / 38%);
    color: inherit;
    font-size: 0.6875rem;
    cursor: pointer;

    svg { width: 12px; height: 12px; }
  }

  &__control:hover,
  &__footer a:hover { background: rgb(255 255 255 / 75%); }

  a:focus-visible,
  button:focus-visible { outline: 2px solid #415c64; outline-offset: 4px; }

  &__watermark {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(-8deg);
    color: rgb(85 119 129 / 10%);
    font-family: Georgia, serif;
    font-size: clamp(5rem, 12vw, 9rem);
    line-height: 0.9;
    letter-spacing: -0.065em;
    user-select: none;

    em { margin-left: 2rem; }
  }

  &__empty {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.875rem;
    padding: 1.5rem;
    text-align: center;

    > span { font-size: 1.75rem; color: #7d9e98; }
    p { margin: 0; font-family: var(--va-font-serif); font-size: 1rem; }
    a { font-size: 0.6875rem; border-bottom: 1px solid rgb(65 92 100 / 35%); padding-bottom: 0.2rem; }
  }

  &__danmaku {
    position: absolute;
    inset: 5.25rem 0 4rem;
    container-type: inline-size;
    pointer-events: none;
  }

  &__lane {
    position: absolute;
    width: 100%;
    height: 2.25rem;
  }

  &__message {
    position: absolute;
    left: 100%;
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    max-width: min(32rem, 85vw);
    padding: 0.5rem 0.9rem;
    border: 1px solid rgb(255 255 255 / 75%);
    border-radius: 2rem;
    background: rgb(255 255 255 / 78%);
    box-shadow: 0 3px 16px rgb(65 92 100 / 5%);
    font-size: 0.8125rem;
    line-height: 1.4;
    white-space: nowrap;
    animation: world-drift 24s linear both;

    i { background: var(--message-color); }
  }

  &__nick {
    max-width: 6rem;
    flex-shrink: 0;
    overflow: hidden;
    color: #788e94;
    font-size: 0.6875rem;
    text-overflow: ellipsis;
  }

  &__text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  &--paused &__message { animation-play-state: paused; }

  &__footer a {
    padding: 0.5rem 0.75rem;
    border: 1px solid rgb(255 255 255 / 60%);
    border-radius: 2rem;
    background: rgb(255 255 255 / 30%);
    font-size: 0.75rem;
  }
}

@keyframes world-drift {
  to { transform: translateX(calc(-100cqw - 100%)); }
}

.guestbook-confetti {
  position: fixed;
  inset: 0;
  z-index: 1000;
  overflow: hidden;
  pointer-events: none;

  i {
    position: absolute;
    top: 80%;
    width: 7px;
    height: 11px;
    border-radius: 2px;
    opacity: 0;
    animation: guestbook-pop 2s cubic-bezier(0.15, 0.65, 0.4, 1) both;

    &:nth-child(3n) { width: 8px; height: 8px; border-radius: 50%; }
  }
}

@keyframes guestbook-pop {
  0% { opacity: 0; transform: translate(0, 0) rotate(0); }
  10% { opacity: 1; }
  45% { opacity: 1; transform: translate(calc(var(--x) * 0.6), var(--y)) rotate(calc(var(--turn) * 0.5)); }
  100% { opacity: 0; transform: translate(var(--x), 15vh) rotate(var(--turn)); }
}

@media (prefers-reduced-motion: reduce) {
  .guestbook-confetti { display: none; }
}

@media (max-width: 640px) {
  .guestbook {
    padding: 1.5rem 1rem 2rem;

    &__header h1 span { display: block; }
    &__invitation { display: block; }
    &__invitation > p { margin-top: 0.75rem; }
    &__comments { margin-top: 2.25rem; }
  }

  .guestbook-letter {
    padding: 1.25rem;

    &__heading { margin-bottom: 1rem; }
    &__footer > span:last-child { display: none; }
    :deep(.tk-submit) { grid-template-columns: 1fr; gap: 1rem; }
    :deep(.tk-meta-input) { grid-area: 2 / 1; gap: 1rem; }
    :deep(.tk-row.actions) { grid-area: 3 / 1; justify-content: flex-end; }
    :deep(.tk-comments-container) { grid-template-columns: 1fr; }
  }

  .world-board {
    border-radius: 1rem;

    &__toolbar, &__footer { right: 1rem; left: 1rem; }
    &__footer > span { max-width: 10rem; line-height: 1.7; }
    &__message { font-size: 0.75rem; }
  }
}
</style>
