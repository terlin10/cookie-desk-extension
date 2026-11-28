import type { Cookie } from './cookie'

/** 讀取「目前頁面」範圍：該 URL 實際會送出的 cookie。 */
export interface PageCookieQuery {
  url: string
  storeId?: string
}

/**
 * 瀏覽器介面層：核心只透過這裡接觸 `chrome.cookies`。
 * 寫入、刪除、變更通知會在後續 ticket 加入。
 */
export interface CookieStore {
  getAll(query: PageCookieQuery): Promise<Cookie[]>
}

export interface Clock {
  now(): number
}

export const systemClock: Clock = { now: () => Date.now() }
