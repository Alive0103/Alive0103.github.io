<script lang="ts">
let core: Promise<void> | undefined

function loadCore() {
  return core ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cubism.live2d.com/sdk-web/core/05/live2dcubismcore.min.js'
    script.referrerPolicy = 'strict-origin-when-cross-origin'
    script.onload = () => resolve()
    script.onerror = () => {
      core = undefined
      script.remove()
      reject(new Error('Live2D Core could not load'))
    }
    document.head.appendChild(script)
  })
}
</script>

<script setup lang="ts">
import { Application } from 'pixi.js'
import type { Cubism4InternalModel } from 'pixi-live2d-display/cubism4'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ pose: 'idle' | 'tap' | 'drag', focus: { x: number, y: number } }>()
const emit = defineEmits<{ ready: [], error: [] }>()
const canvas = ref<HTMLCanvasElement>()
let app: Application | undefined
let playMotion: ((group: string) => void) | undefined
let reduce: MediaQueryList

function syncPlayback() {
  if (document.hidden || reduce.matches) app?.stop()
  else app?.start()
}

watch(() => props.pose, (pose, last) => {
  if (!playMotion || reduce.matches || (pose === 'idle' && last !== 'drag')) return
  playMotion({ tap: 'Tap', drag: 'FlickUp', idle: 'FlickDown' }[pose])
})

onMounted(async () => {
  reduce = matchMedia('(prefers-reduced-motion: reduce)')
  try {
    await loadCore()
    const { Live2DModel, MotionPriority } = await import('pixi-live2d-display/cubism4')
    if (!canvas.value) return
    const scene = new Application({
      view: canvas.value, width: 152, height: 152, resolution: Math.min(devicePixelRatio, 2),
      autoStart: false, backgroundAlpha: 0, antialias: true, powerPreference: 'low-power',
    })
    app = scene
    const cat = await Live2DModel.from('/pet/hijiki/hijiki.model3.json', { autoUpdate: false, autoInteract: false })
    if (!canvas.value) {
      cat.destroy()
      return
    }
    // Hijiki uses the original Cubism parameter names for head and eye tracking.
    const rig = cat.internalModel as Cubism4InternalModel
    rig.idParamAngleX = 'PARAM_ANGLE_X'
    rig.idParamAngleY = 'PARAM_ANGLE_Y'
    rig.idParamAngleZ = 'PARAM_ANGLE_Z'
    rig.idParamBodyAngleX = 'PARAM_BODY_ANGLE_X'
    rig.idParamEyeBallX = 'PARAM_EYE_BALL_X'
    rig.idParamEyeBallY = 'PARAM_EYE_BALL_Y'

    // Center the painted silhouette within the model's 2000 × 2500 canvas.
    cat.scale.set(0.072)
    cat.position.set(22, -15)
    scene.stage.addChild(cat)
    playMotion = group => { void cat.motion(group, undefined, MotionPriority.FORCE) }
    scene.ticker.maxFPS = 30
    scene.ticker.add(() => {
      rig.focusController.focus(props.focus.x, -props.focus.y)
      cat.update(scene.ticker.deltaMS)
    })
    cat.update(16)
    scene.render()
    reduce.addEventListener('change', syncPlayback)
    document.addEventListener('visibilitychange', syncPlayback)
    syncPlayback()
    emit('ready')
  } catch {
    if (canvas.value) emit('error')
  }
})

onBeforeUnmount(() => {
  reduce.removeEventListener('change', syncPlayback)
  document.removeEventListener('visibilitychange', syncPlayback)
  app?.destroy(false, { children: true })
})
</script>

<template><canvas ref="canvas" aria-hidden="true" /></template>

<style>
.pet-model { display: block; filter: drop-shadow(0 2px 2px #251b2b38); }
:is(html.dark, html.fleur-route) .pet-model { filter: drop-shadow(0 0 2px #ead5f0ac); }
</style>
