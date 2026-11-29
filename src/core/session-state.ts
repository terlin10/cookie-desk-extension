import type { Cookie } from './cookie'
import type { CookiePatch } from './cookie-patch'
import type { StorageArea } from './ports'
import { EMPTY_SEARCH, type SearchCriteria } from './search'
import type { UndoRecord } from './undo'

/** 取代後固定顯示的結果：搜尋條件組合不變時，清單維持取代前的那一批 */
export interface FrozenResults {
  host: string
  searchKey: string
  shown: string[]
  replaced: string[]
}

const KEYS = {
  pending: 'pendingEdits',
  undo: 'undo',
  newCookie: 'newCookie',
  frozen: 'frozenResults',
  search: 'search',
} as const

/** 重新開啟 popup 時要還原的狀態 */
export interface RestoredSession {
  pending: Record<string, CookiePatch>
  undo: UndoRecord | null
  /** 只還原同一個網站的新 cookie */
  newCookie: Cookie | null
  frozen: FrozenResults | null
  /** 只還原同一個網站的搜尋條件 */
  search: SearchCriteria
}

/**
 * session 區（瀏覽器關閉即清除）的讀寫：未儲存修改、復原、新 cookie、固定結果、搜尋條件。
 * 寫入失敗只記錄警告，記憶體中的狀態仍然有效。
 */
export function createSessionState(area: StorageArea) {
  const save = (key: string, value: unknown) =>
    area.set(key, value).catch((e: unknown) => console.warn(`無法保存 ${key}`, e))

  return {
    async load(host: string): Promise<RestoredSession> {
      const [pending, undo, newCookie, frozen, search] = await Promise.all([
        area.get<Record<string, CookiePatch>>(KEYS.pending),
        area.get<UndoRecord | null>(KEYS.undo),
        area.get<{ host: string; cookie: Cookie } | null>(KEYS.newCookie),
        area.get<FrozenResults | null>(KEYS.frozen),
        area.get<{ host: string; criteria: SearchCriteria } | null>(KEYS.search),
      ])
      return {
        pending: pending ?? {},
        undo: undo ?? null,
        newCookie: newCookie?.host === host ? newCookie.cookie : null,
        frozen: frozen ?? null,
        search: search?.host === host ? search.criteria : EMPTY_SEARCH,
      }
    },
    savePending: (pending: ReadonlyMap<string, CookiePatch>) => save(KEYS.pending, Object.fromEntries(pending)),
    saveUndo: (record: UndoRecord | null) => save(KEYS.undo, record),
    saveNewCookie: (host: string, cookie: Cookie | null) => save(KEYS.newCookie, cookie ? { host, cookie } : null),
    saveFrozen: (frozen: FrozenResults | null) => save(KEYS.frozen, frozen),
    saveSearch: (host: string, criteria: SearchCriteria) => save(KEYS.search, { host, criteria }),
  }
}
