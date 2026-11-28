import { cookieIdentity, cookieSize, effectiveSameSite, storedDomain, type Cookie, type SameSiteChoice } from './cookie'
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
  | { kind: 'sameSite'; value: SameSiteChoice; emphasis: false }
  | { kind: 'partitioned'; emphasis: true }
  | { kind: 'hostOnly'; emphasis: false }
  | { kind: 'size'; bytes: number; emphasis: false }

/**
 * 可以修改的欄位。storeId 與 partitionKey 不能改；Partitioned 需要依頂層網站產生 partitionKey，
 * 由 ticket 02 開放。
 */
export type CookiePatch = Partial<Omit<Cookie, 'storeId' | 'partitionKey' | 'partitioned'>>

export interface CookieView {
  identity: string
  /** 瀏覽器裡目前的值 */
  cookie: Cookie
  /** 套用未儲存修改後、畫面上顯示的值 */
  withPendingEdit: Cookie
  hasPendingEdit: boolean
  /** 未儲存修改會改變 Cookie 身分：儲存時會刪除原 cookie，並以新 cookie 取代 */
  replacesCookie: boolean
  /** 預計寫入後的 Cookie 身分和清單上另一筆相同：儲存時會覆蓋那一筆 */
  overwritesExisting: boolean
  /** 最近一次儲存失敗的原因；再次編輯時清除 */
  error: SaveError | null
  tags: AttributeTag[]
}

/** rejected 的 reason 為 null 表示瀏覽器沒有說明原因，由介面顯示通用訊息。 */
export type SaveError =
  | { kind: 'validation'; rule: ValidationRule }
  | { kind: 'rejected'; reason: string | null }
  | { kind: 'deleteRejected'; reason: string | null }

export type WorkbenchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'restricted' }
  | { status: 'error'; message: string }
  | { status: 'ready'; host: string; cookies: CookieView[]; notice: Notice | null; undo: UndoLabel | null }

/** 可以復原的上一個操作。 */
export type UndoLabel = { kind: 'edit' | 'delete'; name: string }

/** 復原所需的資訊：操作前受影響 cookie 的狀態，以及操作新建立的 cookie。 */
interface UndoRecord {
  label: UndoLabel
  before: Cookie[]
  created: Cookie[]
}

/** 給 snackbar 顯示的一次性通知；id 每次遞增，讓介面能分辨新通知。 */
export type Notice =
  | { id: number; kind: 'saved' | 'deleted'; name: string }
  | { id: number; kind: 'undone'; label: UndoLabel }
  | { id: number; kind: 'undoFailed'; label: UndoLabel }

export interface Workbench {
  getState(): WorkbenchState
  subscribe(listener: (state: WorkbenchState) => void): () => void
  load(query: PageCookieQuery): Promise<void>
  /** 修改欄位；改回原值的欄位不算未儲存修改，value 中的換行會被移除。 */
  edit(identity: string, patch: CookiePatch): Promise<void>
  /** 把未儲存修改寫回瀏覽器。 */
  save(identity: string): Promise<void>
  /** 丟掉未儲存修改，回到最後一次儲存的狀態。 */
  discard(identity: string): Promise<void>
  /** 切換是否為 Session cookie；取消 Session 時，到期時間預設為 30 天後。 */
  setSessionCookie(identity: string, session: boolean): Promise<void>
  /** 刪除 cookie。 */
  remove(identity: string): Promise<void>
  /** 復原上一個會寫入的操作；復原本身不能再被復原。 */
  undo(): Promise<void>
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

/** cookie value 不能含有換行。 */
function normalizePatch(patch: CookiePatch): CookiePatch {
  return patch.value === undefined ? patch : { ...patch, value: patch.value.replace(/[\r\n]+/g, '') }
}

/** 寫入後瀏覽器會存成的 Cookie 身分（非 HostOnly 的 domain 會補上前導點）。 */
const predictedIdentity = (c: Cookie) => cookieIdentity({ ...c, domain: storedDomain(c) })

const applyPatch = (cookie: Cookie, patch: CookiePatch | undefined): Cookie => (patch ? { ...cookie, ...patch } : cookie)

const PENDING_KEY = 'pendingEdits'
const UNDO_KEY = 'undo'
const DEFAULT_LIFETIME = 30 * 24 * 60 * 60 * 1000

/** Cookie 工作台：不依賴 Vue 的狀態與流程核心。 */
export function createWorkbench({ cookieStore, clock, storage }: WorkbenchDeps): Workbench {
  let state: WorkbenchState = { status: 'idle' }
  const listeners = new Set<(s: WorkbenchState) => void>()

  /** 只有清單載入完成後，才由內部資料產生 ready 狀態；載入中或錯誤時不覆蓋。 */
  let loaded = false
  let host = ''
  let lastQuery: PageCookieQuery | null = null
  let cookies: Cookie[] = []
  const pending = new Map<string, CookiePatch>()
  const errors = new Map<string, SaveError>()
  const saving = new Set<string>()
  let undo: UndoRecord | null = null
  let notice: Notice | null = null
  let noticeSeq = 0

  const set = (next: WorkbenchState) => {
    state = next
    listeners.forEach((l) => l(state))
  }

  const render = () => {
    if (!loaded) return
    const now = clock.now()
    const identities = new Set(cookies.map(cookieIdentity))
    const views = cookies
      .map((cookie): CookieView => {
        const identity = cookieIdentity(cookie)
        const patch = pending.get(identity)
        const withPendingEdit = applyPatch(cookie, patch)
        return {
          identity,
          cookie,
          withPendingEdit,
          hasPendingEdit: !!patch,
          replacesCookie: !!patch && predictedIdentity(withPendingEdit) !== identity,
          overwritesExisting:
            !!patch && predictedIdentity(withPendingEdit) !== identity && identities.has(predictedIdentity(withPendingEdit)),
          error: errors.get(identity) ?? null,
          tags: tagsOf(withPendingEdit, now),
        }
      })
      .sort((a, b) => a.cookie.name.localeCompare(b.cookie.name))
    set({ status: 'ready', host, cookies: views, notice, undo: undo?.label ?? null })
  }

  const find = (identity: string) => cookies.find((c) => cookieIdentity(c) === identity)

  /** 以 base 為基準重新計算未儲存修改；和 base 相同的欄位不算修改。 */
  const setPending = (identity: string, base: Cookie, patch: CookiePatch) => {
    const effective = withoutUnchanged(base, patch)
    if (Object.keys(effective).length) pending.set(identity, effective)
    else pending.delete(identity)
  }

  /** 只保留一層復原：新的會寫入的操作取代舊的。存在 session 區，重新開啟 popup 後仍可復原。 */
  const recordUndo = async (record: UndoRecord | null) => {
    undo = record
    await storage.session.set(UNDO_KEY, record).catch((e: unknown) => console.warn('無法保存復原資訊', e))
  }

  /** 未儲存修改存在 session 區，popup 意外關閉後重新開啟還在；寫入失敗時記憶體中的修改仍有效。 */
  const persistPending = () =>
    storage.session.set(PENDING_KEY, Object.fromEntries(pending)).catch((e: unknown) => {
      console.warn('無法保存未儲存修改', e)
    })

  const api: Workbench = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async load(query) {
      loaded = false
      const pageHostname = pageHost(query.url)
      if (!pageHostname) return set({ status: 'restricted' })
      set({ status: 'loading' })
      try {
        const [fromBrowser, stored, storedUndo] = await Promise.all([
          cookieStore.getAll(query),
          storage.session.get<Record<string, CookiePatch>>(PENDING_KEY),
          storage.session.get<UndoRecord | null>(UNDO_KEY),
        ])
        cookies = fromBrowser
        host = pageHostname
        lastQuery = query
        undo = storedUndo ?? null
        errors.clear()
        pending.clear()
        for (const [identity, patch] of Object.entries(stored ?? {})) pending.set(identity, patch)
        for (const cookie of cookies) {
          const identity = cookieIdentity(cookie)
          const patch = pending.get(identity)
          if (patch) setPending(identity, cookie, patch)
        }
        loaded = true
        render()
      } catch (e) {
        set({ status: 'error', message: e instanceof Error ? e.message : String(e) })
      }
    },
    async edit(identity, patch) {
      const base = find(identity)
      if (!base) return
      errors.delete(identity)
      setPending(identity, base, { ...pending.get(identity), ...normalizePatch(patch) })
      render()
      await persistPending()
    },
    async save(identity) {
      const base = find(identity)
      const patch = pending.get(identity)
      if (!base || !patch || saving.has(identity)) return
      const submitted = applyPatch(base, patch)
      const rule = validateCookie(submitted, base)
      if (rule) {
        errors.set(identity, { kind: 'validation', rule })
        return render()
      }
      saving.add(identity)
      try {
        const result = await cookieStore.set(submitted)
        if (!result.ok) {
          errors.set(identity, { kind: 'rejected', reason: result.reason })
          return render()
        }
        const savedIdentity = cookieIdentity(result.cookie)
        const overwritten =
          savedIdentity === identity ? undefined : cookies.find((c) => cookieIdentity(c) === savedIdentity)
        // Cookie 身分改變：新 cookie 已寫入，再刪除原本的
        const removed = savedIdentity === identity ? { ok: true as const } : await cookieStore.remove(base)
        // 清單：原本那筆換成新的（舊的刪除失敗則兩筆並存）；被新 cookie 覆蓋的另一筆移除
        cookies = cookies.flatMap((c) => {
          const id = cookieIdentity(c)
          if (id === identity) return removed.ok ? [result.cookie] : [c, result.cookie]
          return id === savedIdentity ? [] : [c]
        })
        // 寫入期間若又有新修改，以剛存下的值為基準，移到新的 Cookie 身分上保留
        const latest = pending.get(identity)
        pending.delete(identity)
        pending.delete(savedIdentity)
        errors.delete(savedIdentity)
        if (latest) setPending(savedIdentity, result.cookie, latest)
        if (removed.ok) errors.delete(identity)
        else errors.set(identity, { kind: 'rejected', reason: removed.reason })
        const before = overwritten ? [base, overwritten] : [base]
        const created = before.some((c) => cookieIdentity(c) === savedIdentity) ? [] : [result.cookie]
        await recordUndo({ label: { kind: 'edit', name: base.name }, before, created })
        notice = { id: ++noticeSeq, kind: 'saved', name: result.cookie.name }
        render()
        await persistPending()
      } finally {
        saving.delete(identity)
      }
    },
    async discard(identity) {
      errors.delete(identity)
      const had = pending.delete(identity)
      render()
      if (had) await persistPending()
    },
    async setSessionCookie(identity, session) {
      await api.edit(identity, { expires: session ? null : clock.now() + DEFAULT_LIFETIME })
    },
    async remove(identity) {
      const target = find(identity)
      if (!target) return
      const removed = await cookieStore.remove(target)
      if (!removed.ok) {
        errors.set(identity, { kind: 'deleteRejected', reason: removed.reason })
        return render()
      }
      cookies = cookies.filter((c) => cookieIdentity(c) !== identity)
      pending.delete(identity)
      errors.delete(identity)
      await recordUndo({ label: { kind: 'delete', name: target.name }, before: [target], created: [] })
      notice = { id: ++noticeSeq, kind: 'deleted', name: target.name }
      render()
      await persistPending()
    },
    async undo() {
      const record = undo
      if (!record) return
      await recordUndo(null)
      let failed = 0
      // 先寫回操作前的 cookie，再刪除操作新建立的（和改 Cookie 身分時的順序一致，避免遺失資料）
      for (const cookie of record.before) {
        if (!(await cookieStore.set(cookie)).ok) failed++
      }
      const restored = new Set(record.before.map(cookieIdentity))
      for (const cookie of record.created) {
        if (restored.has(cookieIdentity(cookie))) continue
        if (!(await cookieStore.remove(cookie)).ok) failed++
      }
      if (lastQuery) {
        try {
          cookies = await cookieStore.getAll(lastQuery)
        } catch (e) {
          console.warn('復原後無法重新讀取 cookie', e)
        }
      }
      notice = { id: ++noticeSeq, kind: failed ? 'undoFailed' : 'undone', label: record.label }
      render()
    },
    dismissNotice(id) {
      if (notice?.id !== id) return
      notice = null
      render()
    },
  }
  return api
}
