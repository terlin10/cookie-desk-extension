import type { StorageArea } from './ports'

/** 介面語言 */
export type Locale = 'zh-TW' | 'en'
/** 語言設定：auto 依瀏覽器語言決定 */
export type LanguageSetting = 'auto' | Locale
/** 主題設定：system 跟隨系統的明暗 */
export type ThemeSetting = 'system' | 'light' | 'dark'

/** 使用者的語言與主題設定；locale 是實際套用的介面語言 */
export interface Preferences {
  language: LanguageSetting
  theme: ThemeSetting
  locale: Locale
}

/** `zh-*` 一律顯示正體中文，其他語言顯示英文。 */
function resolveLocale(language: LanguageSetting, browserLanguage: string): Locale {
  if (language !== 'auto') return language
  return browserLanguage.toLowerCase().startsWith('zh') ? 'zh-TW' : 'en'
}

/** sync 區裡保存的設定 */
interface StoredPreferences {
  language: LanguageSetting
  theme: ThemeSetting
}

const KEY = 'preferences'
/** 可選的語言與主題，依介面上的顯示順序 */
export const LANGUAGE_SETTINGS: readonly LanguageSetting[] = ['auto', 'zh-TW', 'en']
export const THEME_SETTINGS: readonly ThemeSetting[] = ['system', 'light', 'dark']
const DEFAULTS: StoredPreferences = { language: 'auto', theme: 'system' }

/** 讀到不認得的值（例如舊版本或手動改過）時退回預設值 */
function sanitize(stored: Partial<StoredPreferences> | undefined): StoredPreferences {
  return {
    language: LANGUAGE_SETTINGS.find((l) => l === stored?.language) ?? DEFAULTS.language,
    theme: THEME_SETTINGS.find((t) => t === stored?.theme) ?? DEFAULTS.theme,
  }
}

/**
 * 語言與主題設定：保存在 sync 區，跟著 Chrome 帳號同步。
 * 寫入失敗只記錄警告，這次 popup 內仍然套用新的設定。
 */
export function createPreferences(area: StorageArea, browserLanguage: string) {
  let stored = DEFAULTS
  let current = toPreferences(stored)
  const listeners = new Set<(p: Preferences) => void>()

  function toPreferences(s: StoredPreferences): Preferences {
    return { ...s, locale: resolveLocale(s.language, browserLanguage) }
  }

  function apply(next: StoredPreferences) {
    stored = next
    current = toPreferences(next)
    for (const listener of listeners) listener(current)
  }

  async function update(patch: Partial<StoredPreferences>) {
    const next = { ...stored, ...patch }
    apply(next)
    await area.set(KEY, next).catch((e: unknown) => console.warn('無法保存語言與主題設定', e))
  }

  return {
    get: () => current,
    subscribe(listener: (p: Preferences) => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** 讀取失敗時使用預設值；兩種情況都會通知訂閱者，讓介面套用 */
    async load() {
      let next = DEFAULTS
      try {
        next = sanitize(await area.get<Partial<StoredPreferences>>(KEY))
      } catch (e) {
        console.warn('無法讀取語言與主題設定，使用預設值', e)
      }
      apply(next)
    },
    setLanguage: (language: LanguageSetting) => update({ language }),
    setTheme: (theme: ThemeSetting) => update({ theme }),
  }
}
