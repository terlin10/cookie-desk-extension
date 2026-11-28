<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { submitOnEnter } from '../keyboard'

const props = defineProps<{ modelValue: string; label: string; placeholder?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; submit: [] }>()

const LINE_HEIGHT = 18
const MAX_LINES = 6
const PADDING_Y = 4

const el = ref<HTMLTextAreaElement>()
const focused = ref(false)

/** 平常只顯示一行；聚焦時依內容自動增高，最多 6 行。 */
function resize() {
  const area = el.value
  if (!area) return
  if (!focused.value) {
    area.style.height = `${LINE_HEIGHT + PADDING_Y}px`
    return
  }
  area.style.height = 'auto'
  area.style.height = `${Math.min(area.scrollHeight, LINE_HEIGHT * MAX_LINES + PADDING_Y)}px`
}

watch([() => props.modelValue, focused], () => nextTick(resize))
onMounted(resize)

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLTextAreaElement).value)
  // 核心可能正規化輸入（例如移除換行）；結果和原值相同時 Vue 不會更新 DOM，這裡手動同步
  nextTick(() => {
    if (el.value && el.value.value !== props.modelValue) el.value.value = props.modelValue
  })
}

const onEnter = submitOnEnter(() => emit('submit'))
</script>

<template>
  <textarea
    ref="el"
    :value="modelValue"
    :aria-label="label"
    :placeholder="placeholder"
    :wrap="focused ? 'soft' : 'off'"
    rows="1"
    spellcheck="false"
    autocomplete="off"
    class="-mx-1 block w-[calc(100%+0.5rem)] resize-none rounded px-1 py-0.5 font-mono text-[12px] leading-[18px] text-fg-muted outline-none focus:bg-surface-muted focus:text-fg focus:ring-1 focus:ring-accent"
    :class="focused ? 'overflow-y-auto break-all' : 'overflow-hidden'"
    @input="onInput"
    @keydown.enter="onEnter"
    @focus="focused = true"
    @blur="focused = false"
  />
</template>
