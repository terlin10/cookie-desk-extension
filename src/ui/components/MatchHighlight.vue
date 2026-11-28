<script setup lang="ts">
import { computed } from 'vue'
import type { MatchRange } from '../../core/search'

const props = defineProps<{ text: string; ranges: MatchRange[] }>()

/** 依符合的片段切開文字，交給模板渲染，內容一律經過 Vue 跳脫。 */
const segments = computed(() => {
  const out: { text: string; match: boolean }[] = []
  let last = 0
  for (const { start, end } of props.ranges) {
    if (start > last) out.push({ text: props.text.slice(last, start), match: false })
    out.push({ text: props.text.slice(start, end), match: true })
    last = end
  }
  if (last < props.text.length) out.push({ text: props.text.slice(last), match: false })
  return out
})
</script>

<template>
  <p class="truncate font-mono text-[11px] text-fg-muted">
    <template v-for="(segment, i) in segments" :key="i">
      <mark v-if="segment.match" class="rounded-sm bg-highlight text-fg">{{ segment.text }}</mark>
      <template v-else>{{ segment.text }}</template>
    </template>
  </p>
</template>
