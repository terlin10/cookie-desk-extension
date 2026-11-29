import { cookieIdentity, storedDomain, type Cookie } from '../cookie'
import { DEFAULT_STORE_ID, matchesQuery } from '../cookie-query'
import type { Clock, CookieChange, CookieStore, CookieQuery, RemoveResult, SettingsStorage, StorageArea, WriteResult } from '../ports'


/** 建立測試用 cookie，只需要指定和情境有關的欄位。 */
export function makeCookie(overrides: Partial<Cookie> & Pick<Cookie, 'name'>): Cookie {
  return {
    value: '',
    domain: 'app.example.com',
    path: '/',
    expires: null,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax',
    hostOnly: true,
    partitioned: false,
    storeId: DEFAULT_STORE_ID,
    ...overrides,
  }
}

/** 記憶體版 CookieStore：依範圍與分區模擬 `chrome.cookies.getAll`。 */
export class FakeCookieStore implements CookieStore {
  cookies: Cookie[]
  failNextGetAll: Error | null = null
  /** 設定後，下一次寫入會被瀏覽器拒絕，並回傳這個原因。 */
  rejectNextSet: string | null = null
  /** 設定後，下一次刪除會失敗，並回傳這個原因。 */
  rejectNextRemove: string | null = null
  /**
   * 擴充功能自己寫入時，變更事件什麼時候送達：immediate 是寫入的 Promise resolve 之前；
   * late 是之後，在下一次寫入開始時或下一個 macrotask 送達（逐筆寫入時會落在兩筆之間）。
   * Chrome 不保證事件和寫入結果的先後。
   */
  ownWriteEvents: 'immediate' | 'late' = 'late'
  private listeners = new Set<(change: CookieChange) => void>()
  private lateEvents: CookieChange[] = []
  private paused: Promise<void> | null = null

  constructor(cookies: Cookie[] = []) {
    this.cookies = cookies
  }

  async getAll(query: CookieQuery): Promise<Cookie[]> {
    if (this.failNextGetAll) {
      const err = this.failNextGetAll
      this.failNextGetAll = null
      throw err
    }
    // 先取快照再等待，模擬讀取期間瀏覽器狀態又改變的情況
    const snapshot = this.cookies.filter((c) => matchesQuery(c, query)).map((c) => ({ ...c }))
    if (this.paused) await this.paused
    return snapshot
  }

  /** 暫停之後的讀取：讀取會先取快照，等呼叫回傳的函式才完成。 */
  pauseGetAll(): () => void {
    let release!: () => void
    this.paused = new Promise((r) => (release = r))
    return () => {
      this.paused = null
      release()
    }
  }

  onChanged(listener: (change: CookieChange) => void) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private emit(change: CookieChange) {
    this.listeners.forEach((l) => l({ removed: change.removed, cookie: { ...change.cookie } }))
  }

  private emitOwn(change: CookieChange) {
    if (this.ownWriteEvents === 'immediate') return this.emit(change)
    this.lateEvents.push(change)
    setTimeout(() => this.flushLateEvents(), 0)
  }

  private flushLateEvents() {
    const events = this.lateEvents
    this.lateEvents = []
    events.forEach((e) => this.emit(e))
  }

  /** 存入瀏覽器（同一 Cookie 身分覆蓋），回傳存下的內容。 */
  private store(cookie: Cookie): Cookie {
    // 和 Chrome 一樣：非 HostOnly 的 domain 會存成有前導點的形式
    const stored = { ...cookie, domain: storedDomain(cookie) }
    const id = cookieIdentity(stored)
    const i = this.cookies.findIndex((c) => cookieIdentity(c) === id)
    if (i >= 0) this.cookies[i] = stored
    else this.cookies.push(stored)
    return stored
  }

  private drop(cookie: Cookie): Cookie | undefined {
    const id = cookieIdentity(cookie)
    const existing = this.cookies.find((c) => cookieIdentity(c) === id)
    this.cookies = this.cookies.filter((c) => cookieIdentity(c) !== id)
    return existing
  }

  /** 模擬網站寫入 cookie（新增或修改），立即送出變更事件。 */
  siteSet(cookie: Cookie) {
    this.emit({ removed: false, cookie: this.store(cookie) })
  }

  /** 模擬網站刪除 cookie，立即送出變更事件。 */
  siteRemove(cookie: Cookie) {
    const removed = this.drop(cookie)
    if (removed) this.emit({ removed: true, cookie: removed })
  }

  async set(cookie: Cookie): Promise<WriteResult> {
    this.flushLateEvents()
    if (this.rejectNextSet) {
      const reason = this.rejectNextSet
      this.rejectNextSet = null
      return { ok: false, reason }
    }
    const stored = this.store(cookie)
    this.emitOwn({ removed: false, cookie: stored })
    return { ok: true, cookie: { ...stored } }
  }

  async remove(cookie: Cookie): Promise<RemoveResult> {
    this.flushLateEvents()
    if (this.rejectNextRemove) {
      const reason = this.rejectNextRemove
      this.rejectNextRemove = null
      return { ok: false, reason }
    }
    const removed = this.drop(cookie)
    if (removed) this.emitOwn({ removed: true, cookie: removed })
    return { ok: true }
  }

  findAll(name: string): Cookie[] {
    return this.cookies.filter((c) => c.name === name)
  }

  find(name: string): Cookie | undefined {
    return this.cookies.find((c) => c.name === name)
  }
}

class MemoryArea implements StorageArea {
  data = new Map<string, string>()
  /** 設定後，下一次 get 會丟出這個錯誤 */
  failNextGet: Error | null = null
  async get<T>(key: string) {
    if (this.failNextGet) {
      const err = this.failNextGet
      this.failNextGet = null
      throw err
    }
    const raw = this.data.get(key)
    return raw === undefined ? undefined : (JSON.parse(raw) as T)
  }
  async set(key: string, value: unknown) {
    this.data.set(key, JSON.stringify(value))
  }
}

/** 記憶體版 SettingsStorage；同一個實例跨工作台共用，可模擬重新開啟 popup。 */
export class FakeSettingsStorage implements SettingsStorage {
  session = new MemoryArea()
  sync = new MemoryArea()
}

export class FixedClock implements Clock {
  constructor(private time: number) {}
  now() {
    return this.time
  }
  set(time: number) {
    this.time = time
  }
}
