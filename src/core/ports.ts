import type { Cookie, PartitionKey } from './cookie'

/** popup 所在的分頁：URL 與它所屬的 cookie store（無痕視窗有自己的 storeId）。 */
export interface PageCookieQuery {
  url: string
  storeId?: string
}

/**
 * 依範圍讀取 cookie。url：該 URL 實際會送出的 cookie（目前頁面）；domain：該網域與所有子網域的 cookie（整個網站）。
 * 這兩個條件只篩選非 Partitioned 的 cookie。有 partitionKey 時，再加上該分區內所有網域的 Partitioned cookie
 * （包含第三方嵌入內容寫入的）。
 */
export type CookieQuery = ({ url: string } | { domain: string }) & {
  storeId?: string
  partitionKey?: PartitionKey
}

/** reason 為 null 表示瀏覽器拒絕但沒有說明原因。 */
export type WriteResult = { ok: true; cookie: Cookie } | { ok: false; reason: string | null }

/** 瀏覽器裡的一筆 cookie 變更。removed 表示被刪除或過期；被覆寫時只會收到一筆帶新值的變更。 */
export interface CookieChange {
  removed: boolean
  cookie: Cookie
}

/** 瀏覽器介面層：核心只透過這裡接觸 `chrome.cookies`。 */
export interface CookieStore {
  getAll(query: CookieQuery): Promise<Cookie[]>
  /** 寫入（新增或覆蓋同一 Cookie 身分的）cookie；成功時回傳瀏覽器實際存下的內容。 */
  set(cookie: Cookie): Promise<WriteResult>
  /** 依 Cookie 身分刪除 cookie。 */
  remove(cookie: Cookie): Promise<RemoveResult>
  /** 訂閱所有 cookie 變更（包含擴充功能自己寫入的）；回傳取消訂閱的函式。 */
  onChanged(listener: (change: CookieChange) => void): () => void
}

export type RemoveResult = { ok: true } | { ok: false; reason: string | null }

export interface StorageArea {
  get<T>(key: string): Promise<T | undefined>
  set(key: string, value: unknown): Promise<void>
}

/** session 區：瀏覽器關閉即清除；sync 區：跟著 Chrome 帳號同步。 */
export interface SettingsStorage {
  session: StorageArea
  sync: StorageArea
}

export interface Clock {
  now(): number
}

export const systemClock: Clock = { now: () => Date.now() }
