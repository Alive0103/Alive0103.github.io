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
import { onBeforeUnmount, onMounted, ref } from 'vue'

export type PetPose = 'idle' | 'tap' | 'drag' | 'pet' | 'excited' | 'sleep'

const props = defineProps<{
  pose: PetPose
  focus: { x: number, y: number }
  tilt?: number
}>()
const emit = defineEmits<{ ready: [], error: [] }>()
const canvas = ref<HTMLCanvasElement>()
let app: Application | undefined
let reduce: MediaQueryList

function syncPlayback() {
  if (document.hidden || reduce.matches) app?.stop()
  else app?.start()
}

onMounted(async () => {
  reduce = matchMedia('(prefers-reduced-motion: reduce)')
  try {
    await loadCore()
    const { Live2DModel } = await import('pixi-live2d-display/cubism4')
    if (!canvas.value) return
    const scene = new Application({
      view: canvas.value, width: 152, height: 152, resolution: Math.min(devicePixelRatio, 2),
      autoStart: false, backgroundAlpha: 0, antialias: true, powerPreference: 'low-power',
    })
    app = scene
    const cat = await Live2DModel.from('/pet/little-cat/cat.model3.json', { autoUpdate: false, autoInteract: false })
    if (!canvas.value) {
      cat.destroy()
      return
    }
    const rig = cat.internalModel as Cubism4InternalModel
    const parameters = rig.coreModel

    let smile = 0
    let lift = 0
    let purr = 0
    let excited = 0
    let sleep = 0
    let elapsed = 0

    rig.on('beforeModelUpdate', () => {
      const dt = Math.min(scene.ticker.deltaMS, 64)
      elapsed += dt / 1000
      const blend = 1 - Math.exp(-dt / 100)

      smile += (Number(props.pose === 'tap') - smile) * blend
      lift += (Number(props.pose === 'drag') - lift) * blend
      purr += (Number(props.pose === 'pet') - purr) * blend
      excited += (Number(props.pose === 'excited') - excited) * blend
      sleep += (Number(props.pose === 'sleep') - sleep) * (1 - Math.exp(-dt / 240))

      // Subtle breathing & gentle head sway
      const purrWave = Math.sin(elapsed * 7.5) * purr
      const bounceWave = Math.sin(elapsed * 12) * excited
      const sleepBreath = Math.sin(elapsed * 1.8) * sleep

      const eyeClose = Math.min(1, 0.85 * smile + 0.92 * purr + 0.96 * sleep + 0.35 * excited)
      parameters.addParameterValueById('ParamEyeLOpen', -eyeClose)
      parameters.addParameterValueById('ParamEyeROpen', -eyeClose)

      const mouth = 0.42 * smile + 0.28 * purr + 0.78 * excited + 0.12 * Math.max(0, sleepBreath)
      parameters.addParameterValueById('ParamMouthOpenY', mouth)

      const dragTilt = (props.tilt ?? 0) * 14 * lift
      const angleZ = 8 * smile + 10 * purrWave + 12 * bounceWave - 6 * lift + dragTilt + 4 * sleepBreath
      parameters.addParameterValueById('ParamAngleZ', angleZ)

      const arms = 20 * smile + 14 * purr + 30 * excited - 26 * lift - 10 * sleep
      parameters.addParameterValueById('ParamArms', arms)
    })

    cat.scale.set(0.14)
    cat.position.set(20, 0)
    scene.stage.addChild(cat)
    scene.ticker.maxFPS = 30
    scene.ticker.add(() => {
      const fx = props.pose === 'sleep' ? 0 : props.focus.x
      const fy = props.pose === 'sleep' ? -0.45 : -props.focus.y
      rig.focusController.focus(fx, fy)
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
