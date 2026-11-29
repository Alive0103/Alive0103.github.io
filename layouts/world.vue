<script setup lang="ts">
import { useFrontmatter } from 'valaxy'

const frontmatter = useFrontmatter<{ boardBackground?: string }>()
</script>

<template>
  <YunLayoutWrapper>
    <WorldGuestbook :background="frontmatter.boardBackground" />
  </YunLayoutWrapper>
</template>
