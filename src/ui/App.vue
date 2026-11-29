<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import IconCookie from '~icons/lucide/cookie'
import IconPlus from '~icons/lucide/plus'
import IconShieldAlert from '~icons/lucide/shield-alert'
import IconTriangleAlert from '~icons/lucide/triangle-alert'
import { useI18n } from '../i18n'
import { useWorkbench } from './use-workbench'
import CookieRow from './components/CookieRow.vue'
import EmptyState from './components/EmptyState.vue'
import NoticeSnackbar from './components/NoticeSnackbar.vue'
import DeleteAllButton from './components/DeleteAllButton.vue'
import SearchBar from './components/SearchBar.vue'
import SettingsMenu from './components/SettingsMenu.vue'
import ScopeBar from './components/ScopeBar.vue'
import ReplaceBar from './components/ReplaceBar.vue'
import IconSearchX from '~icons/lucide/search-x'
import UndoButton from './components/UndoButton.vue'
import { useOperationLabels } from './labels'

const { state, workbench } = useWorkbench()
const { t, locale } = useI18n()
const { undoLabel } = useOperationLabels()
const countText = computed(() => {
  const s = state.value
  if (s.status !== 'ready') return t('scope.count', { count: 0 })
  return s.filtering
    ? t('scope.matched', { matched: s.matchedCount, count: s.savedCount })
    : t('scope.count', { count: s.savedCount })
})

watchEffect(() => {
  document.documentElement.lang = locale.value
  document.title = countText.value
})
</script>

<template>
  <div class="relative flex h-full flex-col">
    <SearchBar v-if="state.status === 'ready'" :search="state.search" :error="state.searchError" />
    <ReplaceBar v-if="state.status === 'ready' && state.search.query" :summary="state.replace" />
    <div v-if="state.status !== 'ready'" class="flex justify-end px-3 pt-2">
      <SettingsMenu />
    </div>
    <ScopeBar
      v-if="state.status === 'ready'"
      class="border-b border-line"
      :scope="state.scope"
      :domain="state.scopeDomain"
      :count-text="countText"
    />
    <div
      v-if="state.status === 'ready' && state.showUndoBanner && state.undo"
      class="mx-3 mt-2 flex items-center gap-2 rounded-md bg-accent-soft px-3 py-1.5 text-[12px]"
    >
      <span class="min-w-0 flex-1 truncate">{{ t('undo.banner', { label: undoLabel(state.undo) }) }}</span>
      <UndoButton class="border-accent/40 text-accent-fg hover:bg-accent-soft" />
    </div>

    <main class="min-h-0 flex-1 overflow-y-auto">
      <EmptyState v-if="state.status === 'restricted'" :title="t('empty.restricted.title')" :body="t('empty.restricted.body')">
        <IconShieldAlert class="size-8" />
      </EmptyState>
      <EmptyState v-else-if="state.status === 'error'" :title="t('status.error', { message: state.message })">
        <IconTriangleAlert class="size-8 text-danger" />
      </EmptyState>
      <EmptyState v-else-if="state.status === 'ready' && state.savedCount === 0 && state.cookies.length === 0" :title="t('empty.noCookies')">
        <IconCookie class="size-8" />
      </EmptyState>
      <EmptyState v-else-if="state.status === 'ready' && state.cookies.length === 0" :title="t('search.noMatches')">
        <IconSearchX class="size-8" />
      </EmptyState>
      <ul v-else-if="state.status === 'ready'" class="space-y-1.5 px-3 pt-1 pb-4">
        <CookieRow v-for="view in state.cookies" :key="view.identity" :view="view" />
      </ul>
      <p v-else class="py-10 text-center text-fg-muted" role="status">{{ t('status.loading') }}</p>
    </main>

    <footer v-if="state.status === 'ready'" class="relative flex h-12 shrink-0 items-center gap-2 border-t border-line px-3">
      <NoticeSnackbar :notice="state.notice" />
      <button
        type="button"
        class="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-medium text-on-accent hover:bg-accent-hover"
        @click="workbench.addCookie()"
      >
        <IconPlus class="size-4" />{{ t('action.addCookie') }}
      </button>
      <span class="flex-1" />
      <DeleteAllButton :summary="state.deleteAll" />
    </footer>

  </div>
</template>
