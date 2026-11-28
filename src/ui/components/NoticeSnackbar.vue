<script setup lang="ts">
import { onScopeDispose, watch } from 'vue'
import type { Notice } from '../../core/workbench'
import { useOperationLabels } from '../labels'
import { useWorkbench } from '../use-workbench'
import UndoButton from './UndoButton.vue'

const props = defineProps<{ notice: Notice | null; canUndo: boolean }>()
const { workbench } = useWorkbench()
const { noticeText } = useOperationLabels()

const DURATION = 8000
let timer: ReturnType<typeof setTimeout> | undefined

watch(
  () => props.notice?.id,
  (id) => {
    clearTimeout(timer)
    if (id !== undefined) timer = setTimeout(() => workbench.dismissNotice(id), DURATION)
  },
  { immediate: true },
)
onScopeDispose(() => clearTimeout(timer))
</script>

<template>
  <div class="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center" role="status" aria-live="polite">
    <Transition
      enter-from-class="translate-y-2 opacity-0"
      leave-to-class="translate-y-2 opacity-0"
      enter-active-class="transition duration-150"
      leave-active-class="transition duration-150"
    >
      <div
        v-if="notice"
        :key="notice.id"
        class="pointer-events-auto flex w-full items-center gap-3 rounded-lg bg-fg px-3 py-2 text-[12px] text-surface shadow-lg"
      >
        <span class="min-w-0 flex-1 truncate">{{ noticeText(notice) }}</span>
        <UndoButton
          v-if="canUndo && (notice.kind === 'saved' || notice.kind === 'deleted')"
          class="border-surface/40 hover:bg-surface/10"
        />
      </div>
    </Transition>
  </div>
</template>
