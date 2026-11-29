<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

interface Point {
  x: number
  y: number
}

const layer = useTemplateRef<HTMLDivElement>('layer')
const colors = ['gold', 'lilac', 'blue']
let preference: MediaQueryList
let previous: Point | null = null
let pointer: Point
let frame = 0
let count = 0

function sparkle(x: number, y: number) {
  const container = layer.value!
  const particle = document.createElement('span')
  const star = count++ % 3 === 0
  const size = star ? 10 + Math.random() * 8 : 2 + Math.random() * 2

  particle.className = `cursor-stardust__particle${star ? ' cursor-stardust__particle--star' : ''}`
  particle.style.cssText = `
    left: ${x - size / 2 + (Math.random() - 0.5) * 8}px;
    top: ${y - size / 2 + (Math.random() - 0.5) * 8}px;
    width: ${size}px;
    height: ${size}px;
    --spark-color: var(--stardust-${colors[Math.floor(count / 3) % colors.length]});
    --dx: ${(Math.random() - 0.5) * 32}px;
    --dy: ${10 + Math.random() * 28}px;
    --turn: ${(Math.random() - 0.5) * 100}deg;
    --life: ${650 + Math.random() * 400}ms;
  `
  particle.addEventListener('animationend', () => particle.remove(), { once: true })

  // Keep fast sweeps light, even on large screens.
  if (container.childElementCount >= 80)
    container.firstElementChild!.remove()
  container.appendChild(particle)
}

function draw() {
  frame = 0

  if (!previous) {
    sparkle(pointer.x, pointer.y)
    previous = pointer
    return
  }

  const dx = pointer.x - previous.x
  const dy = pointer.y - previous.y
  const steps = Math.min(5, Math.floor(Math.hypot(dx, dy) / 14))

  for (let i = 1; i <= steps; i++)
    sparkle(previous.x + dx * i / steps, previous.y + dy * i / steps)

  if (steps)
    previous = pointer
}

function move(event: PointerEvent) {
  if (!preference.matches || event.pointerType !== 'mouse')
    return

  if (event.buttons) {
    reset()
    return
  }

  pointer = { x: event.clientX, y: event.clientY }
  if (!frame)
    frame = requestAnimationFrame(draw)
}

function reset() {
  cancelAnimationFrame(frame)
  frame = 0
  previous = null
  layer.value!.replaceChildren()
}

onMounted(() => {
  preference = window.matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)')
  document.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerleave', reset)
  document.addEventListener('visibilitychange', reset)
  window.addEventListener('blur', reset)
  preference.addEventListener('change', reset)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointermove', move)
  document.removeEventListener('pointerleave', reset)
  document.removeEventListener('visibilitychange', reset)
  window.removeEventListener('blur', reset)
  preference.removeEventListener('change', reset)
  reset()
})
</script>

<template>
  <Teleport to="body">
    <div ref="layer" class="cursor-stardust" aria-hidden="true" />
  </Teleport>
</template>

<style>
.cursor-stardust {
  --stardust-gold: #c99a54;
  --stardust-lilac: #a18bd0;
  --stardust-blue: #72abc9;

  position: fixed;
  inset: 0;
  z-index: 1200;
  overflow: hidden;
  contain: strict;
  pointer-events: none;
}

html.dark .cursor-stardust,
html.fleur-route .cursor-stardust {
  --stardust-gold: #f2cd8f;
  --stardust-lilac: #c4b4ef;
  --stardust-blue: #a1d9ea;
}

.cursor-stardust__particle {
  position: absolute;
  border-radius: 50%;
  background: var(--spark-color);
  opacity: 0;
  animation: cursor-stardust-drift var(--life) ease-out forwards;
}

.cursor-stardust__particle--star {
  border-radius: 0;
  background: none;
  filter: drop-shadow(0 0 3px var(--spark-color));
}

.cursor-stardust__particle--star::before {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, #fffaf1 0 10%, var(--spark-color) 55%);
  clip-path: polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%);
  content: '';
}

@keyframes cursor-stardust-drift {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) scale(0.3) rotate(0deg);
  }
  18% {
    opacity: 0.85;
  }
  30% {
    transform: translate3d(calc(var(--dx) * 0.2), calc(var(--dy) * 0.2), 0) scale(1) rotate(calc(var(--turn) * 0.2));
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--dx), var(--dy), 0) scale(0.15) rotate(var(--turn));
  }
}
</style>
