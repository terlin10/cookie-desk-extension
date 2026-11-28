import { browser, type Browser } from 'wxt/browser'
import type { SettingsStorage, StorageArea } from '../core/ports'

function area(storage: Browser.storage.StorageArea): StorageArea {
  return {
    async get<T>(key: string) {
      const result = await storage.get(key)
      return result[key] as T | undefined
    },
    async set(key, value) {
      await storage.set({ [key]: value })
    },
  }
}

/** `chrome.storage` 的正式實作。 */
export const chromeSettingsStorage: SettingsStorage = {
  session: area(browser.storage.session),
  sync: area(browser.storage.sync),
}
