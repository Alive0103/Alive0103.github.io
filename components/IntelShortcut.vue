<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const router = useRouter()
const route = useRoute()
const lastNonIntelPath = ref('/')

function onKeyDown(e: KeyboardEvent) {
  // 匹配 Ctrl + Shift + I（不劫持 macOS 的 Cmd + Option + I 开发者工具）
  const isKeyI = e.code === 'KeyI' || e.key?.toLowerCase() === 'i'
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && isKeyI) {
    e.preventDefault()
    e.stopPropagation()
    if (route.path.startsWith('/intel')) {
      router.push(lastNonIntelPath.value || '/')
    }
    else {
      lastNonIntelPath.value = route.fullPath || '/'
      router.push('/intel/')
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, { capture: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown, { capture: true })
})
</script>

<template>
  <span style="display:none" aria-hidden="true" />
</template>
