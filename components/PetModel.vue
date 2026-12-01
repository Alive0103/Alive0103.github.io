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

const props = defineProps<{ pose: 'idle' | 'tap' | 'drag', focus: { x: number, y: number } }>()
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
    // Blend the petting and pickup poses over the model's gaze, blink and physics.
    let smile = 0
    let lift = 0
    rig.on('beforeModelUpdate', () => {
      const blend = 1 - Math.exp(-scene.ticker.deltaMS / 110)
      smile += (Number(props.pose === 'tap') - smile) * blend
      lift += (Number(props.pose === 'drag') - lift) * blend
      parameters.addParameterValueById('ParamEyeLOpen', -0.85 * smile)
      parameters.addParameterValueById('ParamEyeROpen', -0.85 * smile)
      parameters.addParameterValueById('ParamMouthOpenY', 0.45 * smile)
      parameters.addParameterValueById('ParamAngleZ', 8 * smile - 6 * lift)
      parameters.addParameterValueById('ParamArms', 20 * smile - 26 * lift)
    })

    cat.scale.set(0.14)
    cat.position.set(20, 0)
    scene.stage.addChild(cat)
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
