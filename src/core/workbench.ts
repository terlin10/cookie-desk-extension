import { cookieIdentity, cookieSize, effectiveSameSite, storedDomain, type Cookie, type SameSiteChoice } from './cookie'
import { describeExpiry, type Expiry } from './expiry'
import type { Clock, CookieStore, PageCookieQuery, SettingsStorage } from './ports'
import { compileSearch, EMPTY_SEARCH, type CompiledSearch, matchesCookie, valueMatchRanges, type MatchRange, type SearchCriteria } from './search'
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
  /** 搜尋比對到的 value 片段（只在比對 value 時有值） */
  valueMatches: MatchRange[]
  /** 還沒儲存過的新 cookie（identity 為 NEW_COOKIE_ID） */
  isNew: boolean
  /** 預計寫入後的 Cookie 身分和清單上另一筆相同：儲存時會覆蓋那一筆 */
  overwritesExisting: boolean
  /** 最近一次儲存失敗的原因；再次編輯時清除 */
  error: WriteError | null
  tags: AttributeTag[]
}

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
      cookies: CookieView[]
      notice: Notice | null
      /** 瀏覽器裡的 cookie 數量（不含還沒儲存的新 cookie） */
      savedCount: number
      /** 符合搜尋條件的 cookie 數量（不含還沒儲存的新 cookie） */
      matchedCount: number
      search: SearchCriteria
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

/** 範圍：目前頁面（ticket 02 會加入整個網站） */
export type Scope = 'page'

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

/** 可以復原的上一個操作。 */
export type UndoLabel = { kind: 'add' | 'edit' | 'delete'; name: string } | { kind: 'deleteAll'; count: number }

/** 復原所需的資訊：操作前受影響 cookie 的狀態，以及操作新建立的 cookie。 */
interface UndoRecord {
  /** 操作發生的網站；只在同一個網站提供復原 */
  host: string
  label: UndoLabel
  before: Cookie[]
  created: Cookie[]
}

/** 給 snackbar 顯示的一次性通知；id 每次遞增，讓介面能分辨新通知。 */
export type Notice =
  | { id: number; kind: 'added' | 'saved' | 'deleted'; name: string; undoable: boolean }
  | { id: number; kind: 'deletedAll'; deleted: number; failed: number; undoable: boolean }
  | { id: number; kind: 'undone'; label: UndoLabel; undoable: false }
  | { id: number; kind: 'undoFailed'; label: UndoLabel; failed: number; total: number; undoable: false }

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
  /** 更新搜尋條件；只傳要改的欄位。 */
  setSearch(criteria: Partial<SearchCriteria>): void
  /** 在清單頂部加入一筆套用預設值的新 cookie；同一時間最多一筆。 */
  addCookie(): Promise<void>
  /** 刪除目前顯示的所有 cookie（有搜尋條件時只刪除符合的）；逐筆執行，一筆失敗不影響其他筆。 */
  removeAll(): Promise<void>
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

/** 只保留可以修改的欄位（新 cookie 轉成未儲存修改時，去掉 storeId 等不可修改的欄位）。 */
function editableFields(c: CookiePatch | Cookie): CookiePatch {
  const { storeId: _s, partitionKey: _k, partitioned: _p, ...rest } = c as Cookie
  return rest
}

const applyPatch = (cookie: Cookie, patch: CookiePatch | undefined): Cookie => (patch ? { ...cookie, ...patch } : cookie)

/** 還沒儲存的新 cookie 在清單上的 identity。 */
export const NEW_COOKIE_ID = 'new'

const PENDING_KEY = 'pendingEdits'
const UNDO_KEY = 'undo'
const NEW_COOKIE_KEY = 'newCookie'
/** Chrome 一般視窗的 cookie store */
const DEFAULT_STORE_ID = '0'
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
  /** 還沒儲存的新 cookie */
  let newCookie: Cookie | null = null
  const pending = new Map<string, CookiePatch>()
  const errors = new Map<string, WriteError>()
  /** 正在寫入或刪除的 cookie；同一筆不重複送出 */
  const busy = new Set<string>()
  let undoRecord: UndoRecord | null = null
  let notice: Notice | null = null
  let search: SearchCriteria = EMPTY_SEARCH
  let removingAll = false
  let noticeSeq = 0

  const set = (next: WorkbenchState) => {
    state = next
    listeners.forEach((l) => l(state))
  }

  const render = () => {
    if (!loaded) return
    const now = clock.now()
    const compiled = compileSearch(search)
    const identities = new Set(cookies.map(cookieIdentity))
    const toView = (cookie: Cookie, isNew: boolean): CookieView => {
      const identity = isNew ? NEW_COOKIE_ID : cookieIdentity(cookie)
      const patch = isNew ? undefined : pending.get(identity)
      const withPendingEdit = applyPatch(cookie, patch)
      const predicted = predictedIdentity(withPendingEdit)
      const changesIdentity = isNew || (!!patch && predicted !== identity)
      return {
        identity,
        cookie,
        withPendingEdit,
        hasPendingEdit: isNew || !!patch,
        isNew,
        valueMatches: [],
        replacesCookie: !isNew && changesIdentity,
        overwritesExisting: changesIdentity && identities.has(predicted),
        error: errors.get(identity) ?? null,
        tags: tagsOf(withPendingEdit, now),
      }
    }
    const views = cookies
      .map((cookie) => toView(cookie, false))
      // 瀏覽器裡的值或畫面上的值（含未儲存修改）任一符合就顯示，編輯中的 cookie 不會因為改了內容而消失
      .filter((view) => isShown(compiled, view.cookie))
      .map((view) => ({ ...view, valueMatches: valueMatchRanges(compiled, view.withPendingEdit.value) }))
      .sort((a, b) => a.cookie.name.localeCompare(b.cookie.name))
    const undo = currentUndo()
    const matchedCount = views.length
    if (newCookie) views.unshift(toView(newCookie, true))
    set({
      status: 'ready',
      host,
      cookies: views,
      savedCount: cookies.length,
      matchedCount,
      search,
      filtering: compiled.kind === 'pattern',
      deleteAll: (() => {
        const targets = deleteAllTargets(compiled)
        return {
          count: targets.length,
          withPendingEdits: targets.filter((c) => pending.has(cookieIdentity(c))).length,
          filtering: compiled.kind === 'pattern',
          query: search.query,
          scope: 'page',
          inProgress: removingAll,
        }
      })(),
      searchError: compiled.kind === 'invalid' ? compiled.message : null,
      notice,
      undo: undo?.label ?? null,
      showUndoBanner: !!undo && !notice,
    })
  }

  /** 瀏覽器裡的值或畫面上的值（含未儲存修改）任一符合搜尋條件就顯示 */
  const isShown = (compiled: CompiledSearch, cookie: Cookie) =>
    matchesCookie(compiled, cookie) || matchesCookie(compiled, applyPatch(cookie, pending.get(cookieIdentity(cookie))))

  /** 「刪除全部」的對象：目前顯示的 cookie，排除正在儲存或刪除中的 */
  const deleteAllTargets = (compiled: CompiledSearch) =>
    cookies.filter((c) => isShown(compiled, c) && !busy.has(cookieIdentity(c)))

  const currentUndo = () => (undoRecord?.host === host ? undoRecord : null)

  const find = (identity: string) => cookies.find((c) => cookieIdentity(c) === identity)

  /** 以 base 為基準重新計算未儲存修改；和 base 相同的欄位不算修改。 */
  const setPending = (identity: string, base: Cookie, patch: CookiePatch) => {
    const effective = withoutUnchanged(base, patch)
    if (Object.keys(effective).length) pending.set(identity, effective)
    else pending.delete(identity)
  }

  /** 只保留一層復原：新的會寫入的操作取代舊的。存在 session 區，重新開啟 popup 後仍可復原。 */
  const recordUndo = async (record: UndoRecord | null) => {
    undoRecord = record
    await storage.session.set(UNDO_KEY, record).catch((e: unknown) => console.warn('無法保存復原資訊', e))
  }

  /** 還沒儲存的新 cookie 也是未儲存修改，連同所屬網站存在 session 區。 */
  const persistNewCookie = () =>
    storage.session
      .set(NEW_COOKIE_KEY, newCookie ? { host, cookie: newCookie } : null)
      .catch((e: unknown) => console.warn('無法保存新 cookie', e))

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
        const [fromBrowser, stored, storedUndo, storedNew] = await Promise.all([
          cookieStore.getAll(query),
          storage.session.get<Record<string, CookiePatch>>(PENDING_KEY),
          storage.session.get<UndoRecord | null>(UNDO_KEY),
          storage.session.get<{ host: string; cookie: Cookie } | null>(NEW_COOKIE_KEY),
        ])
        cookies = fromBrowser
        host = pageHostname
        lastQuery = query
        undoRecord = storedUndo ?? null
        newCookie = storedNew?.host === pageHostname ? storedNew.cookie : null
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
      if (identity === NEW_COOKIE_ID) {
        if (!newCookie) return
        errors.delete(NEW_COOKIE_ID)
        newCookie = { ...newCookie, ...normalizePatch(patch) }
        render()
        return void (await persistNewCookie())
      }
      const base = find(identity)
      if (!base) return
      errors.delete(identity)
      setPending(identity, base, { ...pending.get(identity), ...normalizePatch(patch) })
      render()
      await persistPending()
    },
    async save(identity) {
      const isNew = identity === NEW_COOKIE_ID
      // 新 cookie 沒有原本的 cookie；既有 cookie 以未儲存修改套在原本的值上
      const base = isNew ? null : (find(identity) ?? null)
      const patch = pending.get(identity)
      const submitted = isNew ? newCookie : base && patch ? applyPatch(base, patch) : null
      if (!submitted || busy.has(identity)) return
      const rule = validateCookie(submitted, base)
      if (rule) {
        errors.set(identity, { kind: 'validation', rule })
        return render()
      }
      busy.add(identity)
      try {
        // 寫入前先記錄復原資訊；寫入失敗時還原成原本的復原
        const predicted = predictedIdentity(submitted)
        const overwritten = predicted === identity ? undefined : find(predicted)
        const previousUndo = undoRecord
        const undoFor = (created: Cookie): UndoRecord => ({
          host,
          label: { kind: isNew ? 'add' : 'edit', name: base?.name ?? submitted.name },
          before: [base, overwritten].filter((c): c is Cookie => !!c),
          created: cookieIdentity(created) !== identity && !find(cookieIdentity(created)) ? [created] : [],
        })
        await recordUndo(undoFor({ ...submitted, domain: storedDomain(submitted) }))

        const result = await cookieStore.set(submitted)
        if (!result.ok) {
          await recordUndo(previousUndo)
          errors.set(identity, { kind: 'rejected', reason: result.reason })
          return render()
        }
        const savedIdentity = cookieIdentity(result.cookie)
        if (savedIdentity !== predicted) await recordUndo(undoFor(result.cookie))
        // Cookie 身分改變：新 cookie 已寫入，再刪除原本的
        const removed = !base || savedIdentity === identity ? { ok: true as const } : await cookieStore.remove(base)
        // 清單：原本那筆換成新的（舊的刪除失敗則兩筆並存）；被新 cookie 覆蓋的另一筆移除
        cookies = cookies.flatMap((c) => {
          const id = cookieIdentity(c)
          if (id === identity) return removed.ok ? [result.cookie] : [c, result.cookie]
          return id === savedIdentity ? [] : [c]
        })
        if (isNew) cookies.push(result.cookie)
        // 寫入期間若又有新修改，以剛存下的值為基準，移到新的 Cookie 身分上保留
        const latest: CookiePatch | undefined = isNew ? (newCookie ?? undefined) : pending.get(identity)
        if (isNew) newCookie = null
        pending.delete(identity)
        pending.delete(savedIdentity)
        errors.delete(savedIdentity)
        if (latest) setPending(savedIdentity, result.cookie, editableFields(latest))
        if (removed.ok) errors.delete(identity)
        else errors.set(identity, { kind: 'rejected', reason: removed.reason })
        notice = { id: ++noticeSeq, kind: isNew ? 'added' : 'saved', name: result.cookie.name, undoable: true }
        render()
        await Promise.all([persistPending(), persistNewCookie()])
      } finally {
        busy.delete(identity)
      }
    },
    async discard(identity) {
      errors.delete(identity)
      if (identity === NEW_COOKIE_ID) {
        newCookie = null
        render()
        return void (await persistNewCookie())
      }
      const had = pending.delete(identity)
      render()
      if (had) await persistPending()
    },
    async setSessionCookie(identity, session) {
      await api.edit(identity, { expires: session ? null : clock.now() + DEFAULT_LIFETIME })
    },
    async remove(identity) {
      if (identity === NEW_COOKIE_ID) return api.discard(identity)
      const target = find(identity)
      if (!target || busy.has(identity)) return
      busy.add(identity)
      try {
        const previousUndo = undoRecord
        await recordUndo({ host, label: { kind: 'delete', name: target.name }, before: [target], created: [] })
        const removed = await cookieStore.remove(target)
        if (!removed.ok) {
          await recordUndo(previousUndo)
          errors.set(identity, { kind: 'deleteRejected', reason: removed.reason })
          return render()
        }
        cookies = cookies.filter((c) => cookieIdentity(c) !== identity)
        pending.delete(identity)
        errors.delete(identity)
        notice = { id: ++noticeSeq, kind: 'deleted', name: target.name, undoable: true }
        render()
        await persistPending()
      } finally {
        busy.delete(identity)
      }
    },
    async removeAll() {
      if (removingAll) return
      const targets = deleteAllTargets(compileSearch(search))
      if (!targets.length) return
      const ids = targets.map(cookieIdentity)
      ids.forEach((id) => busy.add(id))
      removingAll = true
      render()
      try {
        const previousUndo = undoRecord
        const undoFor = (deleted: Cookie[]): UndoRecord => ({
          host,
          label: { kind: 'deleteAll', count: deleted.length },
          before: deleted,
          created: [],
        })
        // 刪除前先記錄全部對象：刪到一半 popup 被關掉，也能復原已經刪掉的
        await recordUndo(undoFor(targets))
        const deleted: Cookie[] = []
        for (const target of targets) {
          const id = cookieIdentity(target)
          const removed = await cookieStore.remove(target)
          if (removed.ok) {
            deleted.push(target)
            pending.delete(id)
            errors.delete(id)
          } else {
            errors.set(id, { kind: 'deleteRejected', reason: removed.reason })
          }
        }
        // 刪完後改成只記錄真正刪掉的；全部失敗時保留原本的復原
        await recordUndo(deleted.length ? undoFor(deleted) : previousUndo)
        const deletedIds = new Set(deleted.map(cookieIdentity))
        cookies = cookies.filter((c) => !deletedIds.has(cookieIdentity(c)))
        const failed = targets.length - deleted.length
        notice = { id: ++noticeSeq, kind: 'deletedAll', deleted: deleted.length, failed, undoable: deleted.length > 0 }
        render()
        await persistPending()
      } finally {
        ids.forEach((id) => busy.delete(id))
        removingAll = false
        render()
      }
    },
    async undo() {
      const record = currentUndo()
      if (!record) return
      await recordUndo(null)
      // 先寫回操作前的 cookie，再刪除操作新建立的（和改 Cookie 身分時的順序一致，避免遺失資料）
      const restored = new Set(record.before.map(cookieIdentity))
      const toRemove = record.created.filter((c) => !restored.has(cookieIdentity(c)))
      let failed = 0
      for (const cookie of record.before) {
        if (!(await cookieStore.set(cookie)).ok) failed++
      }
      for (const cookie of toRemove) {
        if (!(await cookieStore.remove(cookie)).ok) failed++
      }
      // 受影響的 cookie 已回到操作前的狀態，它們的未儲存修改與錯誤不再適用
      for (const cookie of [...record.before, ...record.created]) {
        pending.delete(cookieIdentity(cookie))
        errors.delete(cookieIdentity(cookie))
      }
      await persistPending()
      if (lastQuery) {
        try {
          cookies = await cookieStore.getAll(lastQuery)
        } catch (e) {
          loaded = false
          return set({ status: 'error', message: e instanceof Error ? e.message : String(e) })
        }
      }
      const total = record.before.length + toRemove.length
      notice = failed
        ? { id: ++noticeSeq, kind: 'undoFailed', label: record.label, failed, total, undoable: false }
        : { id: ++noticeSeq, kind: 'undone', label: record.label, undoable: false }
      render()
    },
    setSearch(criteria) {
      search = { ...search, ...criteria }
      render()
    },
    async addCookie() {
      if (!loaded || newCookie) return
      newCookie = {
        name: '',
        value: '',
        domain: host,
        hostOnly: true,
        path: '/',
        expires: null,
        secure: lastQuery?.url.startsWith('https:') ?? false,
        sameSite: 'Lax',
        httpOnly: false,
        partitioned: false,
        storeId: lastQuery?.storeId ?? DEFAULT_STORE_ID,
      }
      render()
      await persistNewCookie()
    },
    dismissNotice(id) {
      if (notice?.id !== id) return
      notice = null
      render()
    },
  }
  return api
}
