<script setup lang="ts">
import { computed, ref } from 'vue'
import IconTrash from '~icons/lucide/trash-2'
import { useI18n } from '../../i18n'
import { useWorkbench } from '../use-workbench'
import ConfirmDialog from './ConfirmDialog.vue'

/** filtering 時只刪除符合搜尋條件的 cookie */
const props = defineProps<{ count: number; filtering: boolean; query: string }>()
const { workbench } = useWorkbench()
const { t } = useI18n()
const confirming = ref(false)

const label = computed(() =>
  t(props.filtering ? 'action.deleteMatched' : 'action.deleteAll', { count: props.count }),
)
const title = computed(() =>
  props.filtering
    ? t('confirm.deleteMatched.title', { count: props.count, query: props.query })
    : t('confirm.deleteAll.title', { count: props.count }),
)

function confirm() {
  confirming.value = false
  void workbench.removeAll()
}
</script>

<template>
  <button
    type="button"
    :disabled="count === 0"
    class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 px-3 text-[12px] text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-40"
    @click="confirming = true"
  >
    <IconTrash class="size-4" />{{ label }}
  </button>
  <ConfirmDialog
    v-if="confirming"
    :title="title"
    :body="t('confirm.delete.body')"
    :confirm-label="t('action.delete')"
    @confirm="confirm"
    @cancel="confirming = false"
  />
</template>
