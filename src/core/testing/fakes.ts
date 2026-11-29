import { cookieIdentity, storedDomain, type Cookie, type PartitionKey } from '../cookie'
import type { Clock, CookieStore, CookieQuery, RemoveResult, SettingsStorage, StorageArea, WriteResult } from '../ports'

export const DEFAULT_STORE_ID = '0'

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

function domainMatches(host: string, c: Cookie): boolean {
  const domain = c.domain.replace(/^\./, '')
  return c.hostOnly ? host === domain : host === domain || host.endsWith(`.${domain}`)
}

function pathMatches(path: string, cookiePath: string): boolean {
  if (path === cookiePath) return true
  if (!path.startsWith(cookiePath)) return false
  return cookiePath.endsWith('/') || path[cookiePath.length] === '/'
}

/** 目前頁面：依 RFC 6265 的 domain／path／secure 規則，該 URL 會送出的 cookie。 */
const sentTo = (u: URL) => (c: Cookie) =>
  domainMatches(u.hostname, c) && pathMatches(u.pathname, c.path) && (!c.secure || u.protocol === 'https:')

/** 整個網站：domain 等於該網域或是它的子網域（和 chrome.cookies.getAll 的 domain 條件相同）。 */
const underDomain = (domain: string) => (c: Cookie) => {
  const d = c.domain.replace(/^\./, '')
  return d === domain || d.endsWith(`.${domain}`)
}

/** 和 Chrome 一樣：沒有指定分區時只回傳非 Partitioned 的 cookie；指定時再加上該分區內的。 */
const inPartition = (c: Cookie, key: PartitionKey | undefined) =>
  !c.partitionKey || c.partitionKey.topLevelSite === key?.topLevelSite

/** 記憶體版 CookieStore：依範圍與分區模擬 `chrome.cookies.getAll`。 */
export class FakeCookieStore implements CookieStore {
  cookies: Cookie[]
  failNextGetAll: Error | null = null
  /** 設定後，下一次寫入會被瀏覽器拒絕，並回傳這個原因。 */
  rejectNextSet: string | null = null
  /** 設定後，下一次刪除會失敗，並回傳這個原因。 */
  rejectNextRemove: string | null = null
  getAllCalls = 0
  setCalls = 0

  constructor(cookies: Cookie[] = []) {
    this.cookies = cookies
  }

  async getAll(query: CookieQuery): Promise<Cookie[]> {
    this.getAllCalls++
    if (this.failNextGetAll) {
      const err = this.failNextGetAll
      this.failNextGetAll = null
      throw err
    }
    const storeId = query.storeId ?? DEFAULT_STORE_ID
    const inScope = 'url' in query ? sentTo(new URL(query.url)) : underDomain(query.domain)
    return this.cookies
      .filter((c) => c.storeId === storeId && inPartition(c, query.partitionKey) && inScope(c))
      .map((c) => ({ ...c }))
  }

  async set(cookie: Cookie): Promise<WriteResult> {
    this.setCalls++
    if (this.rejectNextSet) {
      const reason = this.rejectNextSet
      this.rejectNextSet = null
      return { ok: false, reason }
    }
    // 和 Chrome 一樣：非 HostOnly 的 domain 會存成有前導點的形式
    const stored = { ...cookie, domain: storedDomain(cookie) }
    const id = cookieIdentity(stored)
    const i = this.cookies.findIndex((c) => cookieIdentity(c) === id)
    if (i >= 0) this.cookies[i] = stored
    else this.cookies.push(stored)
    return { ok: true, cookie: { ...stored } }
  }

  async remove(cookie: Cookie): Promise<RemoveResult> {
    if (this.rejectNextRemove) {
      const reason = this.rejectNextRemove
      this.rejectNextRemove = null
      return { ok: false, reason }
    }
    const id = cookieIdentity(cookie)
    this.cookies = this.cookies.filter((c) => cookieIdentity(c) !== id)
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
  async get<T>(key: string) {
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
