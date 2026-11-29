<script setup lang="ts">
import { computed, ref } from 'vue'
import IconTrash from '~icons/lucide/trash-2'
import type { DeleteAllSummary, Scope } from '../../core/workbench'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { useWorkbench } from '../use-workbench'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps<{ summary: DeleteAllSummary }>()
const { workbench } = useWorkbench()
const { t } = useI18n()
const confirming = ref(false)

/** 放進確認視窗句子裡的範圍名稱 */
const SCOPE_NAME: Record<Scope, MessageKey> = { page: 'scope.page', site: 'scope.site' }

const label = computed(() =>
  t(props.summary.filtering ? 'action.deleteMatched' : 'action.deleteAll', { count: props.summary.count }),
)
const title = computed(() => {
  const { count, query, filtering } = props.summary
  const scope = t(SCOPE_NAME[props.summary.scope])
  return filtering
    ? t('confirm.deleteMatched.title', { count, query, scope })
    : t('confirm.deleteAll.title', { count, scope })
})
const body = computed(() => {
  const { withPendingEdits } = props.summary
  return [
    ...(withPendingEdits
      ? [t('confirm.deleteAll.pendingWarning', { pending: withPendingEdits, count: withPendingEdits })]
      : []),
    t('confirm.deleteAll.undoHint'),
  ]
})

function confirm() {
  confirming.value = false
  void workbench.removeAll()
}
</script>

<template>
  <button
    type="button"
    :disabled="summary.count === 0 || summary.inProgress"
    class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 px-3 text-[12px] text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-40"
    @click="confirming = true"
  >
    <IconTrash class="size-4" />{{ label }}
  </button>
  <ConfirmDialog
    v-if="confirming"
    :title="title"
    :body="body"
    :confirm-label="t('action.delete')"
    @confirm="confirm"
    @cancel="confirming = false"
  />
</template>
