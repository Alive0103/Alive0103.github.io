<script setup lang="ts">
import BlogPet from './components/BlogPet.vue'
import CursorStardust from './components/CursorStardust.vue'
// import GlobalMusicBox from './components/GlobalMusicBox.vue'
</script>

<template>
  <ClientOnly>
    <CursorStardust />
    <BlogPet />
    <!-- 音乐馆暂时下线，恢复时取消注释（valaxy.config.ts 的 nav/pages 同理） -->
    <!-- <GlobalMusicBox /> -->
  </ClientOnly>
</template>
