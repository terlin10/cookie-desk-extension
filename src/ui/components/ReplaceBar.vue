<script setup lang="ts">
import { computed, ref } from 'vue'
import IconReplace from '~icons/lucide/replace-all'
import type { ReplaceSummary } from '../../core/workbench'
import { useI18n } from '../../i18n'
import { submitOnEnter } from '../keyboard'
import { useWorkbench } from '../use-workbench'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps<{ summary: ReplaceSummary }>()
const { workbench } = useWorkbench()
const { t } = useI18n()
const confirming = ref(false)

const disabled = computed(() => !props.summary.available || props.summary.targets.length === 0 || props.summary.inProgress)
const askConfirm = () => {
  if (!disabled.value) confirming.value = true
}
const onEnter = submitOnEnter(askConfirm)

const body = computed(() => [
  t('confirm.replace.value', { value: props.summary.value }),
  t('confirm.replace.targets', { names: props.summary.targets.join('、') }),
  t('confirm.replace.undoHint'),
])

function confirm() {
  confirming.value = false
  void workbench.replaceAll()
}
</script>

<template>
  <div class="px-3 pb-2">
    <div class="flex items-center gap-2">
      <input
        :value="summary.value"
        :placeholder="t('replace.placeholder')"
        :aria-label="t('replace.label')"
        :disabled="!summary.available"
        spellcheck="false"
        autocomplete="off"
        class="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface-muted px-3 font-mono text-[12px] outline-none placeholder:font-sans placeholder:text-fg-muted focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
        @input="workbench.setReplaceValue(($event.target as HTMLInputElement).value)"
        @keydown.enter="onEnter"
      />
      <button
        type="button"
        :disabled="disabled"
        class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-accent bg-accent px-3 text-[12px] font-medium text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
        @click="askConfirm"
      >
        <IconReplace class="size-4" />{{ t('replace.submit', { count: summary.targets.length }) }}
      </button>
    </div>
    <p v-if="!summary.available" class="mt-1 text-[11px] text-fg-muted">{{ t('replace.unavailable') }}</p>
    <ConfirmDialog
      v-if="confirming"
      :title="t('confirm.replace.title', { count: summary.targets.length })"
      :body="body"
      :confirm-label="t('action.replace')"
      :danger="false"
      @confirm="confirm"
      @cancel="confirming = false"
    />
  </div>
</template>
