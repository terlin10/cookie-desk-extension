<script setup lang="ts">
import IconUndo from '~icons/lucide/undo-2'
import { useI18n } from '../../i18n'
import { useWorkbench } from '../use-workbench'

const { workbench } = useWorkbench()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[12px] font-medium"
    @click="workbench.undo()"
  >
    <IconUndo class="size-3.5" />{{ t('action.undo') }}
  </button>
</template>
