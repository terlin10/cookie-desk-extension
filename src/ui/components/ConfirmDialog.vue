<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from '../../i18n'

withDefaults(defineProps<{ title: string; body: string[]; confirmLabel: string; danger?: boolean }>(), { danger: true })
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useI18n()

const dialog = ref<HTMLDialogElement>()
const cancelButton = ref<HTMLButtonElement>()

// 破壞性操作：開啟時聚焦在「取消」，避免誤按 Enter 直接執行
onMounted(() => {
  dialog.value?.showModal()
  cancelButton.value?.focus()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="m-auto w-[340px] rounded-xl border border-line bg-surface p-4 text-fg shadow-xl backdrop:bg-backdrop"
    @cancel.prevent="emit('cancel')"
  >
    <h2 class="mb-1 text-[14px] font-semibold">{{ title }}</h2>
    <div class="mb-4 space-y-1 text-[12px] text-fg-muted">
      <p v-for="(line, i) in body" :key="i">{{ line }}</p>
    </div>
    <div class="flex justify-end gap-2 text-[12px]">
      <button
        ref="cancelButton"
        type="button"
        class="h-8 rounded-lg border border-line px-3 outline-none hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-accent"
        @click="emit('cancel')"
      >
        {{ t('action.cancel') }}
      </button>
      <button
        type="button"
        class="h-8 rounded-lg border px-3 font-medium outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent"
        :class="danger ? 'border-danger bg-danger text-on-danger' : 'border-accent bg-accent text-on-accent'"
        @click="emit('confirm')"
      >
        {{ confirmLabel }}
      </button>
    </div>
  </dialog>
</template>
