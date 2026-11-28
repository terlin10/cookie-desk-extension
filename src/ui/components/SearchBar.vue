<script setup lang="ts">
import { computed, type Component } from 'vue'
import IconAtSign from '~icons/lucide/at-sign'
import IconCaseSensitive from '~icons/lucide/case-sensitive'
import IconRegex from '~icons/lucide/regex'
import IconSearch from '~icons/lucide/search'
import IconTextCursorInput from '~icons/lucide/text-cursor-input'
import type { SearchCriteria } from '../../core/search'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { useWorkbench } from '../use-workbench'

const props = defineProps<{ search: SearchCriteria; error: string | null }>()
const { workbench } = useWorkbench()
const { t } = useI18n()

type Toggle = 'caseSensitive' | 'regex' | 'includeValue' | 'includeDomain'
const TOGGLES: { key: Toggle; label: MessageKey; icon: Component }[] = [
  { key: 'caseSensitive', label: 'search.caseSensitive', icon: IconCaseSensitive },
  { key: 'regex', label: 'search.regex', icon: IconRegex },
  { key: 'includeValue', label: 'search.includeValue', icon: IconTextCursorInput },
  { key: 'includeDomain', label: 'search.includeDomain', icon: IconAtSign },
]

const placeholder = computed(() =>
  t(props.search.includeValue || props.search.includeDomain ? 'search.placeholderMore' : 'search.placeholderName'),
)
</script>

<template>
  <div class="px-3 pt-2.5 pb-2">
    <div
      class="flex h-9 items-center gap-1.5 rounded-lg border bg-surface-muted pr-1 pl-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20"
      :class="error ? 'border-danger' : 'border-line'"
    >
      <IconSearch class="size-4 shrink-0 text-fg-muted" />
      <input
        type="search"
        :value="search.query"
        :placeholder="placeholder"
        :aria-label="t('search.label')"
        :aria-invalid="!!error"
        spellcheck="false"
        autocomplete="off"
        class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-muted"
        @input="workbench.setSearch({ query: ($event.target as HTMLInputElement).value })"
      />
      <button
        v-for="toggle in TOGGLES"
        :key="toggle.key"
        type="button"
        :title="t(toggle.label)"
        :aria-label="t(toggle.label)"
        :aria-pressed="search[toggle.key]"
        class="grid size-7 shrink-0 place-items-center rounded-md border"
        :class="
          search[toggle.key]
            ? 'border-accent bg-accent text-on-accent'
            : 'border-transparent text-fg-muted hover:border-line hover:bg-surface'
        "
        @click="workbench.setSearch({ [toggle.key]: !search[toggle.key] })"
      >
        <component :is="toggle.icon" class="size-4" />
      </button>
    </div>
    <p v-if="error" class="mt-1 text-[11px] text-danger" role="alert">{{ t('search.invalid', { message: error }) }}</p>
  </div>
</template>
