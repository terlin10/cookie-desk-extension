import type { Preferences } from '../core/workbench'
import { setLocale } from '../i18n'

/**
 * 把設定套用到頁面：介面語言交給 i18n；主題寫在 <html data-theme>。
 * 跟隨系統時不設 data-theme，由 CSS 的 prefers-color-scheme 決定，系統切換明暗時會即時反映。
 */
export function applyPreferences(preferences: Preferences) {
  setLocale(preferences.locale)
  const root = document.documentElement
  if (preferences.theme === 'system') delete root.dataset.theme
  else root.dataset.theme = preferences.theme
}
