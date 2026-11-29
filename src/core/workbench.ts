import { cookieIdentity, sameCookie, type Cookie } from './cookie'
import {
  applyPatch,
  asStored,
  editableFields,
  normalizePatch,
  predictedIdentity,
  stripNewlines,
  withoutUnchanged,
  withoutValue,
  type CookiePatch,
} from './cookie-patch'
import { runEach, type EachOutcome, type ItemOutcome } from './each-cookie'
import { planReplace } from './replace-plan'
import { DEFAULT_STORE_ID, matchesQuery } from './cookie-query'
import { pageSite, type PageSite } from './page'
import type { CookieChange, CookieQuery, PageCookieQuery } from './ports'
import { compileSearch, EMPTY_SEARCH, matchesCookie, valueMatchRanges, type CompiledSearch, type SearchCriteria } from './search'
import { createSessionState, type FrozenResults } from './session-state'
import { tagsOf } from './tags'
import { affectedIdentities, applyUndo, createUndoRecord, type UndoRecord } from './undo'
import { validateCookie } from './validation'
import {
  NEW_COOKIE_ID,
  type CookieView,
  type Notice,
  type Scope,
  type SiteChange,
  type UndoLabel,
  type Workbench,
  type WorkbenchDeps,
  type WorkbenchState,
  type WriteError,
} from './workbench-types'

export * from './workbench-types'
export type { AttributeTag } from './tags'
export type { CookiePatch } from './cookie-patch'

/** 搜尋條件組合（字串、各開關、範圍）；改變時排除清單與固定結果都會重設 */
const searchKeyOf = (criteria: SearchCriteria, scope: Scope) =>
  JSON.stringify([criteria.query, criteria.caseSensitive, criteria.regex, criteria.includeValue, criteria.includeDomain, scope])

const DEFAULT_LIFETIME = 30 * 24 * 60 * 60 * 1000
/** 讀取期間瀏覽器狀態一直改變時，最多重新讀取的次數 */
const MAX_REFETCH = 2

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Cookie 工作台：不依賴 Vue 的狀態與流程核心。 */
export function createWorkbench({ cookieStore, clock, storage }: WorkbenchDeps): Workbench {
  const session = createSessionState(storage.session)
  let state: WorkbenchState = { status: 'idle' }
  const listeners = new Set<(s: WorkbenchState) => void>()

  /** 只有清單載入完成後，才由內部資料產生 ready 狀態；載入中或錯誤時不覆蓋。 */
  let loaded = false
  /** 目前分頁：載入時的 URL 與 storeId，以及由 URL 算出的網站資訊 */
  let page: { query: PageCookieQuery; site: PageSite } | null = null
  /** 已載入的網站（page.site.host）；復原、搜尋條件等以它為 key */
  let host = ''
  let scope: Scope = 'page'
  /** 每次讀取遞增；較晚開始的讀取完成（或失敗）後，較早的結果不再套用 */
  let fetchSeq = 0
  let cookies: Cookie[] = []
  /** 還沒儲存的新 cookie */
  let newCookie: Cookie | null = null
  const pending = new Map<string, CookiePatch>()
  /** 有未儲存修改、而網站在這段期間更新或刪除了它的 cookie；刪除的仍留在清單上，直到儲存或捨棄 */
  const siteChanges = new Map<string, SiteChange>()
  /** 擴充功能自己正在寫入或刪除的 Cookie 身分（計數）；這段期間的變更事件由寫入流程自己處理 */
  const ownWritesInFlight = new Map<string, number>()
  /** 自己寫入完成的結果（null 表示刪除）；之後送達的相同變更事件據此認出是自己造成的 */
  const ownEchoes = new Map<string, Cookie | null>()
  /** 瀏覽器狀態改變的次數（自己的寫入完成、收到變更事件）；讀取期間有改變，讀到的清單可能已過期 */
  let browserChanges = 0
  const errors = new Map<string, WriteError>()
  /** 正在寫入或刪除的 cookie；同一筆不重複送出 */
  const busy = new Set<string>()
  let undoRecord: UndoRecord | null = null
  let notice: Notice | null = null
  let noticeSeq = 0
  let search: SearchCriteria = EMPTY_SEARCH
  let replaceValue = ''
  const excluded = new Set<string>()
  let frozen: FrozenResults | null = null
  let removingAll = false
  let replacing = false

  const set = (next: WorkbenchState) => {
    state = next
    listeners.forEach((l) => l(state))
  }

  /** 範圍對應的網域：目前頁面是分頁的 hostname，整個網站是 eTLD+1 */
  const scopeDomain = () => (scope === 'site' ? page!.site.site : page!.site.host)

  /** 目前範圍的查詢條件：範圍內的 cookie，加上目前頂層網站分區內的 Partitioned cookie */
  const scopeQuery = (): CookieQuery => {
    const { query: tab, site } = page!
    const common = { ...(tab.storeId ? { storeId: tab.storeId } : {}), partitionKey: site.partitionKey }
    return scope === 'site' ? { domain: site.site, ...common } : { url: tab.url, ...common }
  }

  /**
   * 依目前範圍讀取 cookie；被較新的讀取取代時回傳 null。
   * 讀取期間瀏覽器狀態有改變（自己寫入完成或收到變更事件）時，讀到的清單可能已過期，重新讀取。
   */
  const fetchCookies = async (): Promise<Cookie[] | null> => {
    if (!page) return null
    const seq = ++fetchSeq
    for (let attempt = 0; ; attempt++) {
      const changesBefore = browserChanges
      let result: Cookie[]
      try {
        result = await cookieStore.getAll(scopeQuery())
      } catch (e) {
        if (seq !== fetchSeq) return null
        throw e
      }
      if (seq !== fetchSeq) return null
      if (browserChanges === changesBefore || attempt >= MAX_REFETCH) return result
    }
  }

  /** 登記為自己的寫入：寫入期間，這些 Cookie 身分的變更事件不套用 */
  const ownWrite = async <R>(identities: string[], write: () => Promise<R>): Promise<R> => {
    identities.forEach((id) => ownWritesInFlight.set(id, (ownWritesInFlight.get(id) ?? 0) + 1))
    try {
      return await write()
    } finally {
      for (const id of identities) {
        const left = (ownWritesInFlight.get(id) ?? 1) - 1
        if (left) ownWritesInFlight.set(id, left)
        else ownWritesInFlight.delete(id)
      }
      browserChanges++
    }
  }

  /** 工作台所有的寫入與刪除都經過這裡：登記寫入期間，並記下結果供辨認之後送達的事件 */
  const ownStore = {
    async set(c: Cookie) {
      const result = await ownWrite([cookieIdentity(c), predictedIdentity(c)], () => cookieStore.set(c))
      if (result.ok) ownEchoes.set(cookieIdentity(result.cookie), result.cookie)
      return result
    },
    async remove(c: Cookie) {
      const result = await ownWrite([cookieIdentity(c)], () => cookieStore.remove(c))
      if (result.ok) ownEchoes.set(cookieIdentity(c), null)
      return result
    },
  }

  /** 變更事件是不是自己先前寫入的結果（每筆結果只認一次） */
  const isOwnEcho = (identity: string, removed: boolean, cookie: Cookie) => {
    if (!ownEchoes.has(identity)) return false
    const echo = ownEchoes.get(identity)!
    const matches = removed ? echo === null : echo !== null && sameCookie(echo, cookie)
    if (matches) ownEchoes.delete(identity)
    return matches
  }

  /** 清除未儲存修改與網站變更標記；網站已刪除的 cookie 沒有修改之後，就從清單移除 */
  const dropPending = (identity: string) => {
    if (siteChanges.get(identity) === 'removed') cookies = cookies.filter((c) => cookieIdentity(c) !== identity)
    siteChanges.delete(identity)
    return pending.delete(identity)
  }

  /** 套用未儲存修改；Partitioned 的 partitionKey 依目前頂層網站產生 */
  const withEdit = (cookie: Cookie, patch: CookiePatch | undefined) => applyPatch(cookie, patch, page!.site.partitionKey)

  const find = (identity: string) => cookies.find((c) => cookieIdentity(c) === identity)
  const currentUndo = () => (undoRecord?.host === host ? undoRecord : null)

  // ---------- 顯示中的 cookie ----------

  /** 瀏覽器裡的值或畫面上的值（含未儲存修改）任一符合搜尋條件就顯示 */
  const matchesSearch = (compiled: CompiledSearch, cookie: Cookie) =>
    matchesCookie(compiled, cookie) || matchesCookie(compiled, withEdit(cookie, pending.get(cookieIdentity(cookie))))

  const activeFrozen = () => (frozen?.host === host && frozen.searchKey === searchKeyOf(search, scope) ? frozen : null)

  /** 目前顯示的 cookie（不含新 cookie）：取代後固定結果期間顯示那一批，否則依搜尋條件篩選 */
  const shownCookies = (compiled: CompiledSearch) => {
    const fixed = activeFrozen()
    if (fixed) return cookies.filter((c) => fixed.shown.includes(cookieIdentity(c)))
    return cookies.filter((c) => matchesSearch(compiled, c))
  }

  /** 「刪除全部」的對象：目前顯示的 cookie，排除正在儲存或刪除中的 */
  const deleteAllTargets = (compiled: CompiledSearch) => shownCookies(compiled).filter((c) => !busy.has(cookieIdentity(c)))

  const replacePlan = (compiled: CompiledSearch) =>
    planReplace({
      shown: shownCookies(compiled),
      busy,
      searchValid: compiled.kind === 'pattern',
      value: replaceValue,
      excluded,
    })

  // ---------- 對外狀態 ----------

  const render = () => {
    if (!loaded) return
    const now = clock.now()
    const compiled = compileSearch(search)
    const identities = new Set(cookies.map(cookieIdentity))
    const fixed = activeFrozen()
    const plan = replacePlan(compiled)
    const candidates = new Set(plan.candidates.map(cookieIdentity))

    const toView = (cookie: Cookie, isNew: boolean): CookieView => {
      const identity = isNew ? NEW_COOKIE_ID : cookieIdentity(cookie)
      const patch = isNew ? undefined : pending.get(identity)
      const withPendingEdit = withEdit(cookie, patch)
      const predicted = predictedIdentity(withPendingEdit)
      const changesIdentity = isNew || (!!patch && predicted !== identity)
      return {
        identity,
        cookie,
        withPendingEdit,
        hasPendingEdit: isNew || !!patch,
        siteChange: patch ? (siteChanges.get(identity) ?? null) : null,
        isNew,
        valueMatches: isNew ? [] : valueMatchRanges(compiled, withPendingEdit.value),
        replace: candidates.has(identity)
          ? { included: !excluded.has(identity), willChange: cookie.value !== replaceValue, newValue: replaceValue }
          : null,
        replaced: !!fixed?.replaced.includes(identity),
        replacesCookie: !isNew && changesIdentity,
        overwritesExisting: changesIdentity && identities.has(predicted),
        error: errors.get(identity) ?? null,
        tags: tagsOf(withPendingEdit, now),
      }
    }

    const views = shownCookies(compiled)
      .map((cookie) => toView(cookie, false))
      .sort((a, b) => a.cookie.name.localeCompare(b.cookie.name))
    const matchedCount = views.length
    if (newCookie) views.unshift(toView(newCookie, true))

    const replaceNames = plan.targets.map((c) => c.name)
    const deletable = deleteAllTargets(compiled)
    const undo = currentUndo()
    set({
      status: 'ready',
      host,
      scope,
      scopeDomain: scopeDomain(),
      cookies: views,
      savedCount: cookies.filter((c) => siteChanges.get(cookieIdentity(c)) !== 'removed').length,
      matchedCount,
      search,
      filtering: compiled.kind === 'pattern',
      searchError: compiled.kind === 'invalid' ? compiled.message : null,
      replace: {
        available: compiled.kind === 'pattern',
        value: replaceValue,
        targets: replaceNames,
        inProgress: replacing,
        canReplace: replaceNames.length > 0 && !replacing,
      },
      deleteAll: {
        count: deletable.length,
        withPendingEdits: deletable.filter((c) => pending.has(cookieIdentity(c))).length,
        filtering: compiled.kind === 'pattern',
        query: search.query,
        scope,
        inProgress: removingAll,
      },
      notice,
      undo: undo?.label ?? null,
      showUndoBanner: !!undo && !notice,
    })
  }

  // ---------- 狀態更新 ----------

  /** 以 base 為基準重新計算未儲存修改；和 base 相同的欄位不算修改。 */
  const setPending = (identity: string, base: Cookie, patch: CookiePatch) => {
    const effective = withoutUnchanged(base, patch)
    if (Object.keys(effective).length) pending.set(identity, effective)
    else dropPending(identity)
  }

  /** 只保留一層復原：新的會寫入的操作取代舊的。存在 session 區，重新開啟 popup 後仍可復原。 */
  const recordUndo = async (record: UndoRecord | null) => {
    undoRecord = record
    await session.saveUndo(record)
  }

  const setFrozen = async (next: FrozenResults | null) => {
    frozen = next
    await session.saveFrozen(next)
  }

  /** 寫入前先記錄復原資訊；寫入失敗時還原成原本的復原。 */
  const writeWithUndo = async <R extends { ok: boolean }>(record: UndoRecord, write: () => Promise<R>): Promise<R> => {
    const previous = undoRecord
    await recordUndo(record)
    const result = await write()
    if (!result.ok) await recordUndo(previous)
    return result
  }

  /**
   * 刪除全部與搜尋取代共用的逐筆執行流程：標記處理中與進行中旗標；寫入前先記錄全部對象的復原，
   * 做到一半 popup 被關掉也能復原已完成的；做完改成只記錄成功的，全部失敗時保留原本的復原。
   * 結果由 apply 套用；不論成功或拋出例外，最後都會清掉旗標並更新畫面。
   */
  const runEachWithUndo = async <T>(options: {
    targets: Cookie[]
    label: (count: number) => UndoLabel
    setInProgress: (inProgress: boolean) => void
    run: (target: Cookie) => Promise<ItemOutcome<T>>
    apply: (outcome: EachOutcome<T>) => Promise<void>
  }) => {
    const { targets, label, setInProgress, run, apply } = options
    const ids = targets.map(cookieIdentity)
    ids.forEach((id) => busy.add(id))
    setInProgress(true)
    render()
    try {
      const previousUndo = undoRecord
      const undoFor = (before: Cookie[]) => createUndoRecord(host, label(before.length), before)
      await recordUndo(undoFor(targets))
      const outcome = await runEach(targets, run)
      for (const { target, error } of outcome.failed) errors.set(cookieIdentity(target), error)
      const succeeded = outcome.succeeded.map((s) => s.target)
      await recordUndo(succeeded.length ? undoFor(succeeded) : previousUndo)
      await apply(outcome)
    } finally {
      ids.forEach((id) => busy.delete(id))
      setInProgress(false)
      render()
    }
  }

  // ---------- 網站同步 ----------

  /**
   * 瀏覽器的 cookie 變更：只處理目前範圍內的。沒有未儲存修改的直接更新、新增或移除；有的話保留修改，
   * 更新時基準值換成網站的新值並標上「網站已更新」，刪除時留在清單上並標上「網站已刪除」。
   * 自己造成的變更由寫入流程處理：寫入期間送達的略過，之後送達的依寫入結果認出。
   */
  const applyChange = ({ removed, cookie }: CookieChange) => {
    browserChanges++
    if (!loaded || !page) return
    const identity = cookieIdentity(cookie)
    if (ownWritesInFlight.has(identity) || isOwnEcho(identity, removed, cookie)) return
    const existing = find(identity)
    if (removed || !matchesQuery(cookie, scopeQuery())) {
      if (!existing) return
      if (pending.has(identity)) siteChanges.set(identity, 'removed')
      else {
        cookies = cookies.filter((c) => c !== existing)
        errors.delete(identity)
      }
    } else {
      if (existing && sameCookie(existing, cookie) && !siteChanges.has(identity)) return
      cookies = existing ? cookies.map((c) => (c === existing ? cookie : c)) : [...cookies, cookie]
      const patch = pending.get(identity)
      if (patch) {
        siteChanges.delete(identity)
        setPending(identity, cookie, patch)
        if (pending.has(identity)) siteChanges.set(identity, 'updated')
      }
    }
    render()
    void session.savePending(pending)
  }
  cookieStore.onChanged(applyChange)

  // ---------- 操作 ----------

  const api: Workbench = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async load(query) {
      loaded = false
      const site = pageSite(query.url)
      if (!site) return set({ status: 'restricted' })
      set({ status: 'loading' })
      page = { query, site }
      scope = 'page'
      try {
        const [fromBrowser, restored] = await Promise.all([fetchCookies(), session.load(site.host)])
        if (!fromBrowser) return
        cookies = fromBrowser
        host = site.host
        undoRecord = restored.undo
        newCookie = restored.newCookie
        frozen = restored.frozen
        // 搜尋條件只在同一個網站還原，和固定結果一起讓 popup 意外關閉後回到原狀
        search = restored.search
        errors.clear()
        pending.clear()
        siteChanges.clear()
        ownEchoes.clear()
        for (const [identity, patch] of Object.entries(restored.pending)) pending.set(identity, patch)
        for (const cookie of cookies) {
          const identity = cookieIdentity(cookie)
          const patch = pending.get(identity)
          if (patch) setPending(identity, cookie, patch)
        }
        loaded = true
        render()
      } catch (e) {
        set({ status: 'error', message: errorMessage(e) })
      }
    },

    async setScope(next) {
      if (!loaded || next === scope) return
      scope = next
      try {
        const fromBrowser = await fetchCookies()
        if (!fromBrowser) return
        cookies = fromBrowser
        // 範圍是搜尋條件組合的一部分：排除清單與固定結果重設
        excluded.clear()
        if (frozen) void setFrozen(null)
        render()
      } catch (e) {
        loaded = false
        set({ status: 'error', message: errorMessage(e) })
      }
    },

    async edit(identity, patch) {
      if (identity === NEW_COOKIE_ID) {
        if (!newCookie) return
        errors.delete(NEW_COOKIE_ID)
        newCookie = withEdit(newCookie, normalizePatch(patch))
        render()
        return void (await session.saveNewCookie(host, newCookie))
      }
      const base = find(identity)
      if (!base) return
      errors.delete(identity)
      setPending(identity, base, { ...pending.get(identity), ...normalizePatch(patch) })
      render()
      await session.savePending(pending)
    },

    async save(identity) {
      const isNew = identity === NEW_COOKIE_ID
      // 新 cookie 沒有原本的 cookie；既有 cookie 以未儲存修改套在原本的值上
      const base = isNew ? null : (find(identity) ?? null)
      const patch = pending.get(identity)
      const submitted = isNew ? newCookie : base && patch ? withEdit(base, patch) : null
      if (!submitted || busy.has(identity)) return
      const rule = validateCookie(submitted, base)
      if (rule) {
        errors.set(identity, { kind: 'validation', rule })
        return render()
      }
      busy.add(identity)
      try {
        const predicted = predictedIdentity(submitted)
        const overwritten = predicted === identity ? undefined : find(predicted)
        // 復原時寫回原本的與被覆蓋的；寫入前就已存在的身分不需要刪除
        const undoFor = (created: Cookie) =>
          createUndoRecord(
            host,
            { kind: isNew ? 'add' : 'edit', name: base?.name ?? submitted.name },
            [base, overwritten].filter((c): c is Cookie => !!c),
            [created],
            (id) => !!find(id),
          )
        const result = await writeWithUndo(undoFor(asStored(submitted)), () => ownStore.set(submitted))
        if (!result.ok) {
          errors.set(identity, { kind: 'rejected', reason: result.reason })
          return render()
        }
        const savedIdentity = cookieIdentity(result.cookie)
        // 用自己的版本覆蓋（或重新建立網站已刪除的）：網站變更標記不再適用
        siteChanges.delete(identity)
        siteChanges.delete(savedIdentity)
        if (savedIdentity !== predicted) await recordUndo(undoFor(result.cookie))
        // Cookie 身分改變：新 cookie 已寫入，再刪除原本的
        const removed = !base || savedIdentity === identity ? { ok: true as const } : await ownStore.remove(base)
        // 清單：原本那筆換成新的（舊的刪除失敗則兩筆並存）；被新 cookie 覆蓋的另一筆移除
        cookies = cookies.flatMap((c) => {
          const id = cookieIdentity(c)
          if (id === identity) return removed.ok ? [result.cookie] : [c, result.cookie]
          return id === savedIdentity ? [] : [c]
        })
        if (isNew) cookies.push(result.cookie)
        // 固定結果期間存下的新身分（新增或改名）也要留在清單上
        const fixed = activeFrozen()
        if (fixed && !fixed.shown.includes(savedIdentity)) {
          void setFrozen({ ...fixed, shown: [...fixed.shown, savedIdentity] })
        }
        // 寫入期間若又有新修改，以剛存下的值為基準，移到新的 Cookie 身分上保留
        const latest: CookiePatch | undefined = isNew ? (newCookie ?? undefined) : pending.get(identity)
        if (isNew) newCookie = null
        dropPending(identity)
        dropPending(savedIdentity)
        errors.delete(savedIdentity)
        if (latest) setPending(savedIdentity, result.cookie, editableFields(latest))
        if (removed.ok) errors.delete(identity)
        else errors.set(identity, { kind: 'rejected', reason: removed.reason })
        notice = { id: ++noticeSeq, kind: isNew ? 'added' : 'saved', name: result.cookie.name, undoable: true }
        render()
        await Promise.all([session.savePending(pending), session.saveNewCookie(host, newCookie)])
      } finally {
        busy.delete(identity)
      }
    },

    async discard(identity) {
      errors.delete(identity)
      if (identity === NEW_COOKIE_ID) {
        newCookie = null
        render()
        return void (await session.saveNewCookie(host, null))
      }
      const had = dropPending(identity)
      render()
      if (had) await session.savePending(pending)
    },

    async setSessionCookie(identity, isSession) {
      await api.edit(identity, { expires: isSession ? null : clock.now() + DEFAULT_LIFETIME })
    },

    async remove(identity) {
      if (identity === NEW_COOKIE_ID) return api.discard(identity)
      const target = find(identity)
      if (!target || busy.has(identity)) return
      busy.add(identity)
      try {
        const removed = await writeWithUndo(
          createUndoRecord(host, { kind: 'delete', name: target.name }, [target]),
          () => ownStore.remove(target),
        )
        if (!removed.ok) {
          errors.set(identity, { kind: 'deleteRejected', reason: removed.reason })
          return render()
        }
        cookies = cookies.filter((c) => cookieIdentity(c) !== identity)
        dropPending(identity)
        errors.delete(identity)
        notice = { id: ++noticeSeq, kind: 'deleted', name: target.name, undoable: true }
        render()
        await session.savePending(pending)
      } finally {
        busy.delete(identity)
      }
    },

    async removeAll() {
      if (removingAll) return
      const targets = deleteAllTargets(compileSearch(search))
      if (!targets.length) return
      await runEachWithUndo({
        targets,
        label: (count) => ({ kind: 'deleteAll', count }),
        setInProgress: (v) => (removingAll = v),
        run: async (target): Promise<ItemOutcome<null>> => {
          const removed = await ownStore.remove(target)
          return removed.ok ? { ok: true, value: null } : { ok: false, error: { kind: 'deleteRejected', reason: removed.reason } }
        },
        apply: async (outcome) => {
          const deletedIds = new Set(outcome.succeeded.map((s) => cookieIdentity(s.target)))
          for (const id of deletedIds) {
            dropPending(id)
            errors.delete(id)
          }
          cookies = cookies.filter((c) => !deletedIds.has(cookieIdentity(c)))
          const deleted = deletedIds.size
          notice = { id: ++noticeSeq, kind: 'deletedAll', deleted, failed: outcome.failed.length, undoable: deleted > 0 }
          render()
          await session.savePending(pending)
        },
      })
    },

    async undo() {
      const record = currentUndo()
      if (!record) return
      await recordUndo(null)
      const { failed, total } = await applyUndo(ownStore, record)
      // 受影響的 cookie 已回到操作前的狀態，它們的錯誤不再適用；
      // 搜尋取代只改了 value，其他欄位的未儲存修改仍然有效，其餘操作則一併清除
      const isReplace = record.label.kind === 'replace'
      const restoredById = new Map(record.before.map((c) => [cookieIdentity(c), c]))
      for (const id of affectedIdentities(record)) {
        errors.delete(id)
        const restored = restoredById.get(id)
        if (isReplace && restored) setPending(id, restored, withoutValue(pending.get(id)))
        else dropPending(id)
      }
      if (isReplace && frozen) await setFrozen(null)
      await session.savePending(pending)
      try {
        const fromBrowser = await fetchCookies()
        if (fromBrowser) cookies = fromBrowser
      } catch (e) {
        loaded = false
        return set({ status: 'error', message: errorMessage(e) })
      }
      notice = failed
        ? { id: ++noticeSeq, kind: 'undoFailed', label: record.label, failed, total, undoable: false }
        : { id: ++noticeSeq, kind: 'undone', label: record.label, undoable: false }
      render()
    },

    setSearch(criteria) {
      const next = { ...search, ...criteria }
      if (searchKeyOf(next, scope) !== searchKeyOf(search, scope)) {
        excluded.clear()
        if (frozen) void setFrozen(null)
      }
      search = next
      render()
      void session.saveSearch(host, search)
    },

    setReplaceValue(value) {
      replaceValue = stripNewlines(value)
      render()
    },

    setReplaceExcluded(identity, exclude) {
      if (exclude) excluded.add(identity)
      else excluded.delete(identity)
      render()
    },

    async replaceAll() {
      if (replacing) return
      const compiled = compileSearch(search)
      const { targets } = replacePlan(compiled)
      if (!targets.length) return
      const value = replaceValue
      // 固定結果用開始時的搜尋條件與清單；寫入途中改了搜尋條件，結果就不會被固定
      const searchKey = searchKeyOf(search, scope)
      const shownBefore = shownCookies(compiled).map(cookieIdentity)
      await runEachWithUndo({
        targets,
        label: (count) => ({ kind: 'replace', count }),
        setInProgress: (v) => (replacing = v),
        run: async (target): Promise<ItemOutcome<Cookie>> => {
          const submitted = { ...target, value }
          const rule = validateCookie(submitted, target)
          if (rule) return { ok: false, error: { kind: 'validation', rule } }
          const result = await ownStore.set(submitted)
          return result.ok
            ? { ok: true, value: result.cookie }
            : { ok: false, error: { kind: 'rejected', reason: result.reason } }
        },
        apply: async (outcome) => {
          for (const { target, value: saved } of outcome.succeeded) {
            const id = cookieIdentity(target)
            cookies = cookies.map((c) => (cookieIdentity(c) === id ? saved : c))
            errors.delete(id)
            // value 的未儲存修改被取代結果蓋過，其他欄位的未儲存修改保留
            setPending(id, saved, withoutValue(pending.get(id)))
          }
          const replaced = outcome.succeeded.length
          if (replaced) {
            frozen = { host, searchKey, shown: shownBefore, replaced: outcome.succeeded.map((s) => cookieIdentity(s.target)) }
          }
          notice = { id: ++noticeSeq, kind: 'replaced', replaced, failed: outcome.failed.length, undoable: replaced > 0 }
          await Promise.all([session.saveFrozen(frozen), session.savePending(pending)])
        },
      })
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
        secure: page?.query.url.startsWith('https:') ?? false,
        sameSite: 'Lax',
        httpOnly: false,
        partitioned: false,
        storeId: page?.query.storeId ?? DEFAULT_STORE_ID,
      }
      render()
      await session.saveNewCookie(host, newCookie)
    },

    dismissNotice(id) {
      if (notice?.id !== id) return
      notice = null
      render()
    },
  }
  return api
}
