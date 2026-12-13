<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ArticleGraphLinks from './components/ArticleGraphLinks.vue'
import BlogPet from './components/BlogPet.vue'
import CursorStardust from './components/CursorStardust.vue'
import GlobalPortfolioLauncher from './components/GlobalPortfolioLauncher.vue'
import IntelShortcut from './components/IntelShortcut.vue'
// import GlobalMusicBox from './components/GlobalMusicBox.vue'

const { locale } = useI18n()
onMounted(() => {
  if (locale.value !== 'zh-CN')
    locale.value = 'zh-CN'
  localStorage.setItem('valaxy-locale', 'zh-CN')
})
</script>

<template>
  <ClientOnly>
    <CursorStardust />
    <IntelShortcut />
    <ArticleGraphLinks />
    <BlogPet />
    <GlobalPortfolioLauncher />
    <!-- 音乐馆暂时下线，恢复时取消注释（valaxy.config.ts 的 nav/pages 同理） -->
    <!-- <GlobalMusicBox /> -->
  </ClientOnly>
</template>
