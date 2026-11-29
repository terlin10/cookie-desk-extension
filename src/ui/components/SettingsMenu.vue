<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import IconSettings from '~icons/lucide/settings'
import { LANGUAGE_SETTINGS, THEME_SETTINGS, type LanguageSetting, type Locale, type ThemeSetting } from '../../core/workbench'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { usePreferences } from '../use-workbench'

const { workbench, preferences } = usePreferences()
const { t } = useI18n()

/** 語言名稱用該語言本身的寫法，不隨介面語言翻譯 */
const LANGUAGE_NAMES: Record<Locale, string> = { 'zh-TW': '正體中文', en: 'English' }
const languageLabel = (language: LanguageSetting) =>
  language === 'auto' ? t('settings.languageAuto') : LANGUAGE_NAMES[language]
const THEME_LABELS: Record<ThemeSetting, MessageKey> = {
  system: 'settings.themeSystem',
  light: 'settings.themeLight',
  dark: 'settings.themeDark',
}

const open = ref(false)
const root = ref<HTMLElement>()
const button = ref<HTMLButtonElement>()

/** 點擊 popover 以外的地方就關閉 */
const onPointerDown = (e: PointerEvent) => {
  if (!root.value?.contains(e.target as Node)) open.value = false
}
const onKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return
  open.value = false
  button.value?.focus()
}
const stopListening = () => {
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeydown)
}
watch(open, (isOpen) => {
  if (!isOpen) return stopListening()
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', onKeydown)
})
onScopeDispose(stopListening)

const optionClass = (selected: boolean) =>
  selected ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-fg-muted hover:text-fg'
</script>

<template>
  <div ref="root" class="relative shrink-0">
    <button
      ref="button"
      type="button"
      :title="t('settings.open')"
      :aria-label="t('settings.open')"
      :aria-expanded="open"
      aria-haspopup="dialog"
      class="grid size-7 place-items-center rounded-md border border-line text-fg-muted hover:bg-surface-muted hover:text-fg"
      :class="open && 'bg-surface-muted text-fg'"
      @click="open = !open"
    >
      <IconSettings class="size-3.5" />
    </button>
    <div
      v-if="open"
      role="dialog"
      :aria-label="t('settings.open')"
      class="absolute top-full right-0 z-20 mt-1 w-64 space-y-3 rounded-card border border-line bg-surface p-3 shadow-lg"
    >
      <div role="group" :aria-label="t('settings.language')">
        <p class="mb-1 text-[11px] font-medium text-fg-muted">{{ t('settings.language') }}</p>
        <div class="flex gap-0.5">
          <button
            v-for="language in LANGUAGE_SETTINGS"
            :key="language"
            type="button"
            :aria-pressed="preferences.language === language"
            class="h-7 flex-1 rounded-md border px-2 text-[12px]"
            :class="optionClass(preferences.language === language)"
            @click="workbench.setLanguage(language)"
          >
            {{ languageLabel(language) }}
          </button>
        </div>
      </div>
      <div role="group" :aria-label="t('settings.theme')">
        <p class="mb-1 text-[11px] font-medium text-fg-muted">{{ t('settings.theme') }}</p>
        <div class="flex gap-0.5">
          <button
            v-for="theme in THEME_SETTINGS"
            :key="theme"
            type="button"
            :aria-pressed="preferences.theme === theme"
            class="h-7 flex-1 rounded-md border px-2 text-[12px]"
            :class="optionClass(preferences.theme === theme)"
            @click="workbench.setTheme(theme)"
          >
            {{ t(THEME_LABELS[theme]) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
