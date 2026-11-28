<script setup lang="ts">
defineProps<{ title: string; body?: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-2 px-8 py-14 text-center text-fg-muted" role="status">
    <slot />
    <p class="font-medium text-fg">{{ title }}</p>
    <p v-if="body" class="text-[12px] leading-5">{{ body }}</p>
  </div>
</template>
