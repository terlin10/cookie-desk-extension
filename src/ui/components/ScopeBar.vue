<script setup lang="ts">
import type { Scope } from '../../core/workbench'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { useWorkbench } from '../use-workbench'

defineProps<{ scope: Scope; host: string; site: string; countText: string }>()
const { workbench } = useWorkbench()
const { t } = useI18n()

const OPTIONS: { scope: Scope; label: MessageKey }[] = [
  { scope: 'page', label: 'scope.option.page' },
  { scope: 'site', label: 'scope.option.site' },
]
</script>

<template>
  <div class="flex items-center gap-2 px-3 pb-2">
    <div role="group" :aria-label="t('scope.label')" class="flex shrink-0 rounded-lg border border-line bg-surface-muted p-0.5">
      <button
        v-for="option in OPTIONS"
        :key="option.scope"
        type="button"
        :aria-pressed="scope === option.scope"
        class="h-6 rounded-md px-2.5 text-[12px]"
        :class="scope === option.scope ? 'bg-accent text-on-accent' : 'text-fg-muted hover:text-fg'"
        @click="workbench.setScope(option.scope)"
      >
        {{ t(option.label) }}
      </button>
    </div>
    <span class="min-w-0 flex-1 truncate font-mono text-[12px] text-fg" :title="scope === 'site' ? site : host">
      {{ scope === 'site' ? site : host }}
    </span>
    <span class="shrink-0 text-[12px] text-fg-muted">{{ countText }}</span>
  </div>
</template>
