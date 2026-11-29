<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import IconCheck from '~icons/lucide/check'
import IconChevronUp from '~icons/lucide/chevron-up'
import IconRefreshCw from '~icons/lucide/refresh-cw'
import IconTrash from '~icons/lucide/trash-2'
import IconX from '~icons/lucide/x'
import type { CookiePatch, CookieView } from '../../core/workbench'
import { useI18n } from '../../i18n'
import { useWorkbench } from '../use-workbench'
import AttributeEditor from './AttributeEditor.vue'
import AttributeTag from './AttributeTag.vue'
import MatchHighlight from './MatchHighlight.vue'
import ReplacePreview from './ReplacePreview.vue'
import ValueDecodingPanel from './ValueDecodingPanel.vue'
import { submitOnEnter } from '../keyboard'
import ValueEditor from './ValueEditor.vue'

const props = defineProps<{ view: CookieView }>()
const { workbench } = useWorkbench()
const { t } = useI18n()

const value = computed({
  get: () => props.view.withPendingEdit.value,
  set: (v: string) => void workbench.edit(props.view.identity, { value: v }),
})

const edit = (patch: CookiePatch) => void workbench.edit(props.view.identity, patch)
const save = () => workbench.save(props.view.identity)
const setSession = (session: boolean) => void workbench.setSessionCookie(props.view.identity, session)
type Tab = 'attributes' | 'decode'
/** 展開區目前的分頁；null 表示收合 */
const openTab = ref<Tab | null>(null)
const TABS = [
  { id: 'attributes', label: 'attr.tab' },
  { id: 'decode', label: 'decode.tab' },
] as const
const nameInput = ref<HTMLInputElement>()
// 新增的 cookie 一出現就聚焦 name
onMounted(() => {
  if (props.view.isNew) nameInput.value?.focus()
})
const onNameEnter = submitOnEnter(() => void save())
const discard = () => workbench.discard(props.view.identity)

const errorText = computed(() => {
  const error = props.view.error
  if (!error) return null
  if (error.kind === 'validation') return t('error.prefix', { reason: t(`error.${error.rule}`) })
  if (error.kind === 'deleteRejected') return t('error.deletePrefix', { reason: error.reason ?? t('error.deleteUnknown') })
  return t('error.prefix', { reason: error.reason ?? t('error.rejectedUnknown') })
})
</script>

<template>
  <li class="rounded-card border px-3 py-2" :class="view.hasPendingEdit ? 'border-accent/60' : 'border-line'">
    <div class="flex min-h-7 items-center gap-2">
      <input
        v-if="view.replace"
        type="checkbox"
        :checked="view.replace.included"
        :title="t('replace.include')"
        :aria-label="t('replace.include')"
        class="size-4 shrink-0 accent-accent"
        @change="workbench.setReplaceExcluded(view.identity, !($event.target as HTMLInputElement).checked)"
      />
      <input
        ref="nameInput"
        :value="view.withPendingEdit.name"
        :placeholder="t('cookie.namePlaceholder')"
        :aria-label="t('cookie.nameLabel')"
        spellcheck="false"
        autocomplete="off"
        class="-mx-1 min-w-0 flex-1 truncate rounded px-1 font-semibold outline-none focus:bg-surface-muted focus:ring-1 focus:ring-accent"
        @input="edit({ name: ($event.target as HTMLInputElement).value })"
        @keydown.enter="onNameEnter"
      />
      <span
        v-if="view.replaced"
        class="shrink-0 rounded px-1.5 text-[11px] leading-5 text-accent-fg bg-accent-soft"
        >{{ t('replace.replaced') }}</span
      >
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
      <button
        type="button"
        :title="t('action.delete')"
        :aria-label="t('action.delete')"
        class="grid size-7 shrink-0 place-items-center rounded-md border border-line text-fg-muted hover:border-danger/50 hover:bg-danger/10 hover:text-danger"
        @click="workbench.remove(view.identity)"
      >
        <IconTrash class="size-3.5" />
      </button>
    </div>
    <ValueEditor
      v-model="value"
      :label="t('cookie.valueLabel', { name: view.withPendingEdit.name })"
      :placeholder="t('cookie.valuePlaceholder')"
      class="mt-0.5"
      @submit="save"
    />
    <ReplacePreview
      v-if="view.replace?.included && view.replace.willChange"
      :from="view.cookie.value"
      :to="view.replace.newValue"
    />
    <MatchHighlight
      v-else-if="view.valueMatches.length"
      :text="view.withPendingEdit.value"
      :ranges="view.valueMatches"
      class="mt-0.5"
    />
    <p v-if="view.replacesCookie" class="mt-1 rounded bg-accent-soft px-2 py-1 text-[11px] text-accent-fg">
      {{ t('cookie.replacesHint') }}
    </p>
    <p v-if="view.overwritesExisting" class="mt-1 rounded bg-accent-soft px-2 py-1 text-[11px] text-danger">
      {{ t('cookie.overwritesHint', { name: view.withPendingEdit.name }) }}
    </p>
    <div
      v-if="view.siteChange === 'updated'"
      class="mt-1 flex items-center gap-2 rounded bg-accent-soft px-2 py-1 text-[11px] text-accent-fg"
      role="status"
    >
      <span class="min-w-0 flex-1">{{ t('cookie.siteUpdated') }}</span>
      <button
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-surface px-2 hover:bg-surface-muted"
        @click="discard"
      >
        <IconRefreshCw class="size-3" />{{ t('action.loadLatest') }}
      </button>
    </div>
    <p v-if="view.siteChange === 'removed'" class="mt-1 rounded bg-accent-soft px-2 py-1 text-[11px] text-accent-fg" role="status">
      {{ t('cookie.siteRemoved') }}
    </p>
    <p v-if="errorText" class="mt-1 text-[11px] text-danger" role="alert">{{ errorText }}</p>
    <div class="mt-1.5 flex flex-wrap gap-1">
      <AttributeTag
        v-for="tag in view.tags"
        :key="tag.kind"
        :tag="tag"
        :aria-expanded="openTab !== null"
        @click="openTab = tag.kind === 'format' ? 'decode' : 'attributes'"
      />
    </div>
    <div v-if="openTab" class="mt-2 border-t border-dashed border-line pt-2">
      <div class="mb-2 flex items-center gap-1">
        <div role="tablist" class="flex flex-1 gap-1">
          <button
            v-for="tab in TABS"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="openTab === tab.id"
            class="h-6 rounded-md border px-2 text-[12px]"
            :class="
              openTab === tab.id
                ? 'border-accent/40 bg-accent-soft font-medium text-accent-fg'
                : 'border-line text-fg-muted hover:bg-surface-muted'
            "
            @click="openTab = tab.id"
          >
            {{ t(tab.label) }}
          </button>
        </div>
        <button
          type="button"
          :title="t('action.collapse')"
          :aria-label="t('action.collapse')"
          class="grid size-6 place-items-center rounded-md border border-line text-fg-muted hover:bg-surface-muted"
          @click="openTab = null"
        >
          <IconChevronUp class="size-3.5" />
        </button>
      </div>
      <AttributeEditor
        v-if="openTab === 'attributes'"
        role="tabpanel"
        :view="view"
        @edit="edit"
        @session="setSession"
        @submit="save"
      />
      <ValueDecodingPanel v-else role="tabpanel" :decoding="view.decoding" />
    </div>
  </li>
</template>
