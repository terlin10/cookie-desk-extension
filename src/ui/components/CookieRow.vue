<script setup lang="ts">
import { computed } from 'vue'
import IconCheck from '~icons/lucide/check'
import IconX from '~icons/lucide/x'
import type { CookieView } from '../../core/workbench'
import { useI18n } from '../../i18n'
import { useWorkbench } from '../use-workbench'
import AttributeTag from './AttributeTag.vue'
import ValueEditor from './ValueEditor.vue'

const props = defineProps<{ view: CookieView }>()
const { workbench } = useWorkbench()
const { t } = useI18n()

const value = computed({
  get: () => props.view.withPendingEdit.value,
  set: (v: string) => void workbench.edit(props.view.identity, { value: v }),
})

const save = () => workbench.save(props.view.identity)
const discard = () => workbench.discard(props.view.identity)

const errorText = computed(() => {
  const error = props.view.error
  if (!error) return null
  const reason = error.kind === 'validation' ? t(`error.${error.rule}`) : (error.reason ?? t('error.rejectedUnknown'))
  return t('error.prefix', { reason })
})
</script>

<template>
  <li class="rounded-card border px-3 py-2" :class="view.hasPendingEdit ? 'border-accent/60' : 'border-line'">
    <div class="flex min-h-7 items-center gap-2">
      <p class="min-w-0 flex-1 truncate font-semibold" :title="view.cookie.name">{{ view.cookie.name }}</p>
      <template v-if="view.hasPendingEdit">
        <span class="shrink-0 text-[11px] text-accent-fg">● {{ t('cookie.unsaved') }}</span>
        <button
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-line px-2 text-[12px] hover:bg-surface-muted"
          @click="discard"
        >
          <IconX class="size-3.5" />{{ t('action.discard') }}
        </button>
        <button
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-accent px-2 text-[12px] text-on-accent hover:bg-accent-hover"
          @click="save"
        >
          <IconCheck class="size-3.5" />{{ t('action.save') }}
        </button>
      </template>
    </div>
    <ValueEditor v-model="value" :label="t('cookie.valueLabel', { name: view.cookie.name })" class="mt-0.5" @submit="save" />
    <p v-if="errorText" class="mt-1 text-[11px] text-danger" role="alert">{{ errorText }}</p>
    <div class="mt-1.5 flex flex-wrap gap-1">
      <AttributeTag v-for="tag in view.tags" :key="tag.kind" :tag="tag" />
    </div>
  </li>
</template>
