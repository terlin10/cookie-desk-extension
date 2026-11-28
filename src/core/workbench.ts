import { cookieIdentity, cookieSize, effectiveSameSite, type Cookie } from './cookie'
import { describeExpiry, type Expiry } from './expiry'
import type { Clock, CookieStore, PageCookieQuery, SettingsStorage } from './ports'
import { validateCookie, type ValidationRule } from './validation'

/** 屬性 tag：以資料描述，文字由介面依語言產生。emphasis 表示用強調色的旗標。 */
export type AttributeTag =
  | { kind: 'domain'; value: string; emphasis: false }
  | { kind: 'path'; value: string; emphasis: false }
  | { kind: 'expires'; expiry: Expiry; at: number | null; emphasis: false }
  | { kind: 'httpOnly'; emphasis: true }
  | { kind: 'secure'; emphasis: true }
  | { kind: 'sameSite'; value: 'Lax' | 'Strict' | 'None'; emphasis: false }
  | { kind: 'partitioned'; emphasis: true }
  | { kind: 'hostOnly'; emphasis: false }
  | { kind: 'size'; bytes: number; emphasis: false }

/** 可在不改變 Cookie 身分的前提下修改的欄位（name／domain／path 由 ticket 04 開放）。 */
export type CookiePatch = Partial<Omit<Cookie, 'name' | 'domain' | 'path' | 'storeId' | 'partitionKey'>>

export interface CookieView {
  identity: string
  /** 瀏覽器裡目前的值 */
  cookie: Cookie
  /** 套用未儲存修改後、畫面上顯示的值 */
  draft: Cookie
  /** 有未儲存修改 */
  dirty: boolean
  /** 最近一次儲存失敗的原因；再次編輯時清除 */
  error: SaveError | null
  tags: AttributeTag[]
}

export type SaveError = { kind: 'validation'; rule: ValidationRule } | { kind: 'rejected'; reason: string }

export type WorkbenchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'restricted' }
  | { status: 'error'; message: string }
  | { status: 'ready'; host: string; cookies: CookieView[]; notice: Notice | null }

/** 給 snackbar 顯示的一次性通知；id 每次遞增，讓介面能分辨新通知。 */
export type Notice = { id: number; kind: 'saved'; name: string }

export interface Workbench {
  getState(): WorkbenchState
  subscribe(listener: (state: WorkbenchState) => void): () => void
  load(query: PageCookieQuery): Promise<void>
  /** 修改欄位；改回原值的欄位不算未儲存修改。 */
  edit(identity: string, patch: CookiePatch): Promise<void>
  /** 把未儲存修改寫回瀏覽器。 */
  save(identity: string): Promise<void>
  /** 丟掉未儲存修改，回到最後一次儲存的狀態。 */
  discard(identity: string): Promise<void>
  dismissNotice(id: number): void
}

export interface WorkbenchDeps {
  cookieStore: CookieStore
  clock: Clock
  storage: SettingsStorage
}

const RESTRICTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com'])

/** 只有一般的 http(s) 網頁能存取 cookie；擴充功能商店也被 Chrome 封鎖。 */
function pageHost(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (RESTRICTED_HOSTS.has(parsed.hostname)) return null
  return parsed.hostname
}

function tagsOf(c: Cookie, now: number): AttributeTag[] {
  const tags: AttributeTag[] = [
    { kind: 'domain', value: c.domain, emphasis: false },
    { kind: 'path', value: c.path, emphasis: false },
    { kind: 'expires', expiry: describeExpiry(c.expires, now), at: c.expires, emphasis: false },
  ]
  if (c.httpOnly) tags.push({ kind: 'httpOnly', emphasis: true })
  if (c.secure) tags.push({ kind: 'secure', emphasis: true })
  tags.push({ kind: 'sameSite', value: effectiveSameSite(c.sameSite), emphasis: false })
  if (c.partitioned) tags.push({ kind: 'partitioned', emphasis: true })
  if (c.hostOnly) tags.push({ kind: 'hostOnly', emphasis: false })
  tags.push({ kind: 'size', bytes: cookieSize(c), emphasis: false })
  return tags
}

function withoutUnchanged(base: Cookie, patch: CookiePatch): CookiePatch {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) {
    if (base[k as keyof Cookie] !== v) out[k] = v
  }
  return out as CookiePatch
}

/** Cookie 工作台：不依賴 Vue 的狀態與流程核心。 */
const PENDING_KEY = 'pendingEdits'

export function createWorkbench({ cookieStore, clock, storage }: WorkbenchDeps): Workbench {
  let state: WorkbenchState = { status: 'idle' }
  const listeners = new Set<(s: WorkbenchState) => void>()

  let host = ''
  let cookies: Cookie[] = []
  const pending = new Map<string, CookiePatch>()
  const errors = new Map<string, SaveError>()
  let notice: Notice | null = null
  let noticeSeq = 0

  const set = (next: WorkbenchState) => {
    state = next
    listeners.forEach((l) => l(state))
  }

  const render = () => {
    const now = clock.now()
    const views = cookies
      .map((cookie): CookieView => {
        const identity = cookieIdentity(cookie)
        const patch = pending.get(identity)
        const draft = patch ? { ...cookie, ...patch } : cookie
        return { identity, cookie, draft, dirty: !!patch, error: errors.get(identity) ?? null, tags: tagsOf(draft, now) }
      })
      .sort((a, b) => a.cookie.name.localeCompare(b.cookie.name))
    set({ status: 'ready', host, cookies: views, notice })
  }

  const find = (identity: string) => cookies.find((c) => cookieIdentity(c) === identity)

  /** 未儲存修改存在 session 區，popup 意外關閉後重新開啟還在。 */
  const persistPending = () => storage.session.set(PENDING_KEY, Object.fromEntries(pending))

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async load(query) {
      const pageHostname = pageHost(query.url)
      if (!pageHostname) return set({ status: 'restricted' })
      set({ status: 'loading' })
      try {
        const [loaded, stored] = await Promise.all([
          cookieStore.getAll(query),
          storage.session.get<Record<string, CookiePatch>>(PENDING_KEY),
        ])
        cookies = loaded
        host = pageHostname
        pending.clear()
        for (const [identity, patch] of Object.entries(stored ?? {})) pending.set(identity, patch)
        for (const cookie of cookies) {
          const identity = cookieIdentity(cookie)
          const patch = pending.get(identity)
          if (!patch) continue
          const effective = withoutUnchanged(cookie, patch)
          if (Object.keys(effective).length) pending.set(identity, effective)
          else pending.delete(identity)
        }
        render()
      } catch (e) {
        set({ status: 'error', message: e instanceof Error ? e.message : String(e) })
      }
    },
    async edit(identity, patch) {
      const base = find(identity)
      if (!base) return
      const merged = withoutUnchanged(base, { ...pending.get(identity), ...patch })
      errors.delete(identity)
      if (Object.keys(merged).length) pending.set(identity, merged)
      else pending.delete(identity)
      render()
      await persistPending()
    },
    async save(identity) {
      const base = find(identity)
      const patch = pending.get(identity)
      if (!base || !patch) return
      const draft = { ...base, ...patch }
      const rule = validateCookie(draft, base)
      if (rule) {
        errors.set(identity, { kind: 'validation', rule })
        return render()
      }
      const result = await cookieStore.set(draft)
      if (!result.ok) {
        errors.set(identity, { kind: 'rejected', reason: result.reason })
        return render()
      }
      errors.delete(identity)
      cookies = cookies.map((c) => (c === base ? result.cookie : c))
      pending.delete(identity)
      notice = { id: ++noticeSeq, kind: 'saved', name: result.cookie.name }
      render()
      await persistPending()
    },
    async discard(identity) {
      errors.delete(identity)
      if (!pending.delete(identity)) return render()
      render()
      await persistPending()
    },
    dismissNotice(id) {
      if (notice?.id !== id) return
      notice = null
      render()
    },
  }
}
