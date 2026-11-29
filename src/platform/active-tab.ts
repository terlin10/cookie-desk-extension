import { browser } from 'wxt/browser'
import type { PageCookieQuery } from '../core/ports'

/** popup 所在分頁的 URL 與它所屬的 cookie store（無痕視窗有自己的 storeId）。 */
export async function getActiveTabQuery(): Promise<PageCookieQuery> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url || tab.id === undefined) return { url: '' }
  const stores = await browser.cookies.getAllCookieStores()
  const store = stores.find((s) => s.tabIds.includes(tab.id!))
  return { url: tab.url, ...(store ? { storeId: store.id } : {}) }
}
