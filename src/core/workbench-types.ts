import type { Cookie } from './cookie'
import type { CookiePatch } from './cookie-patch'
import type { Clock, CookieStore, PageCookieQuery, SettingsStorage } from './ports'
import type { LanguageSetting, Preferences, ThemeSetting } from './preferences'
import type { MatchRange, SearchCriteria } from './search'
import type { AttributeTag } from './tags'
import type { ValidationRule } from './validation'
import type { ValueDecoding } from './value-decoding'

/** 還沒儲存的新 cookie 在清單上的 identity。 */
export const NEW_COOKIE_ID = 'new'

/** 範圍：目前頁面或整個網站 */
export type Scope = 'page' | 'site'

export interface CookieView {
  identity: string
  /** 瀏覽器裡目前的值 */
  cookie: Cookie
  /** 套用未儲存修改後、畫面上顯示的值 */
  withPendingEdit: Cookie
  hasPendingEdit: boolean
  /**
   * 有未儲存修改時網站對這筆 cookie 的變更：updated 表示 cookie 已是網站的最新值；removed 表示瀏覽器裡已經沒有它，
   * 儲存會重新建立。兩者畫面上的修改內容都保留，捨棄就回到瀏覽器的現況。
   */
  siteChange: SiteChange | null
  /** 未儲存修改會改變 Cookie 身分：儲存時會刪除原 cookie，並以新 cookie 取代 */
  replacesCookie: boolean
  /** 搜尋比對到的 value 片段（只在比對 value 時有值） */
  valueMatches: MatchRange[]
  /** 搜尋取代的預覽：有取代值且這筆是候選時才有值；included 為是否勾選，willChange 為 value 是否會改變 */
  replace: { included: boolean; willChange: boolean; newValue: string } | null
  /** 這筆在最近一次搜尋取代中被取代過（固定結果期間） */
  replaced: boolean
  /** 還沒儲存過的新 cookie（identity 為 NEW_COOKIE_ID） */
  isNew: boolean
  /** 預計寫入後的 Cookie 身分和清單上另一筆相同：儲存時會覆蓋那一筆 */
  overwritesExisting: boolean
  /** 最近一次儲存失敗的原因；再次編輯時清除 */
  error: WriteError | null
  /** 畫面上 value 的值解碼結果；無法辨識格式時為 null */
  decoding: ValueDecoding | null
  tags: AttributeTag[]
}

/** 網站在使用者編輯期間對 cookie 的變更 */
export type SiteChange = 'updated' | 'removed'

/** 寫入或刪除失敗的原因；reason 為 null 表示瀏覽器沒有說明原因，由介面顯示通用訊息。 */
export type WriteError =
  | { kind: 'validation'; rule: ValidationRule }
  | { kind: 'rejected'; reason: string | null }
  | { kind: 'deleteRejected'; reason: string | null }

export type WorkbenchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'restricted' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      host: string
      scope: Scope
      /** 範圍對應的網域：目前頁面是分頁的 hostname，整個網站是 eTLD+1 */
      scopeDomain: string
      cookies: CookieView[]
      notice: Notice | null
      /** 範圍內、瀏覽器裡的 cookie 數量（不含還沒儲存的新 cookie） */
      savedCount: number
      /** 符合搜尋條件的 cookie 數量（不含還沒儲存的新 cookie） */
      matchedCount: number
      search: SearchCriteria
      /** 搜尋取代的狀態 */
      replace: ReplaceSummary
      /** 「刪除全部」會作用的對象 */
      deleteAll: DeleteAllSummary
      /** 正在依搜尋條件篩選（有搜尋字串且 regex 有效） */
      filtering: boolean
      /** regex 寫錯時的錯誤訊息；此時清單不篩選 */
      searchError: string | null
      /** 目前網站可以復原的上一個操作 */
      undo: UndoLabel | null
      /** snackbar 沒有顯示、但還可以復原時，頂部顯示「上一個操作」橫幅 */
      showUndoBanner: boolean
    }

/** 「刪除全部」的對象摘要，供按鈕與確認視窗顯示；和 removeAll 實際刪除的對象一致。 */
export interface DeleteAllSummary {
  count: number
  /** 其中有未儲存修改的筆數；刪除時這些修改會一併捨棄 */
  withPendingEdits: number
  filtering: boolean
  query: string
  scope: Scope
  inProgress: boolean
}

/** 搜尋取代的摘要；targets 為這次會改動的 cookie 名稱 */
export interface ReplaceSummary {
  /** 搜尋條件有效時才能取代（regex 寫錯時清單不篩選，不能拿來取代全部） */
  available: boolean
  value: string
  targets: string[]
  inProgress: boolean
  /** 有取代值、有目標、不在進行中時才能按下「取代並儲存」 */
  canReplace: boolean
}

/** 可以復原的上一個操作。 */
export type UndoLabel =
  | { kind: 'add' | 'edit' | 'delete'; name: string }
  | { kind: 'deleteAll' | 'replace'; count: number }

/** 給 snackbar 顯示的一次性通知；id 每次遞增，讓介面能分辨新通知。 */
export type Notice =
  | { id: number; kind: 'added' | 'saved' | 'deleted'; name: string; undoable: boolean }
  | { id: number; kind: 'deletedAll'; deleted: number; failed: number; undoable: boolean }
  | { id: number; kind: 'replaced'; replaced: number; failed: number; undoable: boolean }
  | { id: number; kind: 'undone'; label: UndoLabel; undoable: false }
  | { id: number; kind: 'undoFailed'; label: UndoLabel; failed: number; total: number; undoable: false }

export interface Workbench {
  getState(): WorkbenchState
  subscribe(listener: (state: WorkbenchState) => void): () => void
  load(query: PageCookieQuery): Promise<void>
  /** 切換範圍並重新讀取 cookie；排除清單與固定結果會重設。 */
  setScope(scope: Scope): Promise<void>
  /** 修改欄位；改回原值的欄位不算未儲存修改，value 中的換行會被移除。 */
  edit(identity: string, patch: CookiePatch): Promise<void>
  /** 把未儲存修改寫回瀏覽器。 */
  save(identity: string): Promise<void>
  /** 丟掉未儲存修改，回到瀏覽器裡的現況（網站更新過就是最新值，網站刪除了就從清單移除）。 */
  discard(identity: string): Promise<void>
  /** 切換是否為 Session cookie；取消 Session 時，到期時間預設為 30 天後。 */
  setSessionCookie(identity: string, session: boolean): Promise<void>
  /** 刪除 cookie。 */
  remove(identity: string): Promise<void>
  /** 更新搜尋條件；只傳要改的欄位。 */
  setSearch(criteria: Partial<SearchCriteria>): void
  /** 設定取代值（換行會被移除）。 */
  setReplaceValue(value: string): void
  /** 把這筆 cookie 排除在這次取代之外，或重新納入；搜尋條件改變後重設。 */
  setReplaceExcluded(identity: string, excluded: boolean): void
  /** 把所有取代目標的 value 整個換成取代值，逐筆寫入。 */
  replaceAll(): Promise<void>
  /** 在清單頂部加入一筆套用預設值的新 cookie；同一時間最多一筆。 */
  addCookie(): Promise<void>
  /** 刪除目前顯示的所有 cookie（有搜尋條件時只刪除符合的）；逐筆執行，一筆失敗不影響其他筆。 */
  removeAll(): Promise<void>
  /** 復原上一個會寫入的操作；復原本身不能再被復原。 */
  undo(): Promise<void>
  dismissNotice(id: number): void
  /** 從 sync 區讀取語言與主題設定；沒有設定過時是「自動」與「跟隨系統」。 */
  loadPreferences(): Promise<void>
  getPreferences(): Preferences
  /** 訂閱設定變更；回傳取消訂閱的函式。 */
  subscribePreferences(listener: (preferences: Preferences) => void): () => void
  /** 切換語言並存進 sync 區；立即生效。 */
  setLanguage(language: LanguageSetting): Promise<void>
  /** 切換主題並存進 sync 區；立即生效。 */
  setTheme(theme: ThemeSetting): Promise<void>
}

export interface WorkbenchDeps {
  cookieStore: CookieStore
  clock: Clock
  storage: SettingsStorage
  /** 瀏覽器的語言（navigator.language），語言設定為「自動」時用來決定介面語言 */
  browserLanguage: string
}
