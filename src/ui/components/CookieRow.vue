<script setup lang="ts">
import type { CookieView } from '../../core/workbench'
import AttributeTag from './AttributeTag.vue'

defineProps<{ view: CookieView }>()
</script>

<template>
  <li class="rounded-card border border-line px-3 py-2">
    <p class="truncate font-semibold" :title="view.cookie.name">{{ view.cookie.name }}</p>
    <p class="mt-0.5 truncate font-mono text-[12px] text-fg-muted" :title="view.cookie.value">
      {{ view.cookie.value || ' ' }}
    </p>
    <div class="mt-1.5 flex flex-wrap gap-1">
      <AttributeTag v-for="tag in view.tags" :key="tag.kind" :tag="tag" />
    </div>
  </li>
</template>
