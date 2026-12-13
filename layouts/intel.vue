<script setup lang="ts">
</script>

<template>
  <YunLayoutWrapper>
    <div class="intel-layout-wrap">
      <ClientOnly>
        <IntelWorkbench />
        <template #fallback>
          <div class="intel-layout-skeleton">
            正在初始化加密情报工作台……
          </div>
        </template>
      </ClientOnly>
    </div>
  </YunLayoutWrapper>
</template>

<style lang="scss">
.intel-layout-wrap {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: 1rem 1.25rem 4rem;
}

.intel-layout-skeleton {
  display: grid;
  place-items: center;
  height: 420px;
  border: 1px solid var(--va-c-divider);
  border-radius: 1rem;
  background: var(--va-c-bg-soft);
  color: var(--va-c-text-light);
  font-size: 0.9rem;
}
</style>
