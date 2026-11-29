import { cookieIdentity, type Cookie } from './cookie'
import { CookieList } from './cookie-list'
import { applyPatch, asStored, normalizePatch, predictedIdentity, stripNewlines, withoutValue, type CookiePatch } from './cookie-patch'
import { DEFAULT_STORE_ID } from './cookie-query'
import { runEach, type EachOutcome, type ItemOutcome } from './each-cookie'
import { createOwnWrites } from './own-writes'
import { pageSite } from './page'
import { planReplace } from './replace-plan'
import { createScopeReader, inScope, scopeDomain, type PageContext } from './scope-reader'
import { compileSearch, EMPTY_SEARCH, matchesCookie, type CompiledSearch, type SearchCriteria } from './search'
import { createSessionState, type FrozenResults } from './session-state'
import { affectedIdentities, applyUndo, createUndoRecord, type UndoRecord } from './undo'
import { validateCookie } from './validation'
import { createPreferences } from './preferences'
import { buildReadyState } from './view-model'
import {
  NEW_COOKIE_ID,
  type Notice,
  type Scope,
  type UndoLabel,
  type Workbench,
  type WorkbenchDeps,
  type WorkbenchState,
} from './workbench-types'

export * from './workbench-types'
export type { AttributeTag } from './tags'
export type { JwtTime, ValueDecoding, ValueFormat } from './value-decoding'
export type { RelativeTime } from './expiry'
export type { CookiePatch } from './cookie-patch'
export type { LanguageSetting, Locale, Preferences, ThemeSetting } from './preferences'
export { LANGUAGE_SETTINGS, THEME_SETTINGS } from './preferences'

/** 搜尋條件組合（字串、各開關、範圍）；改變時排除清單與固定結果都會重設 */
const searchKeyOf = (criteria: SearchCriteria, scope: Scope) =>
  JSON.stringify([criteria.query, criteria.caseSensitive, criteria.regex, criteria.includeValue, criteria.includeDomain, scope])

const DEFAULT_LIFETIME = 30 * 24 * 60 * 60 * 1000

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Cookie 工作台：不依賴 Vue 的狀態與流程核心。模組分工見 docs/agents/core-modules.md。 */
export function createWorkbench({ cookieStore, clock, storage, browserLanguage }: WorkbenchDeps): Workbench {
  const preferences = createPreferences(storage.sync, browserLanguage)
  const session = createSessionState(storage.session)
  const ownWrites = createOwnWrites(cookieStore)
  const reader = createScopeReader(cookieStore, ownWrites.watchChanges)
  const list = new CookieList()
  let state: WorkbenchState = { status: 'idle' }
  const listeners = new Set<(s: WorkbenchState) => void>()

  /** 只有清單載入完成後，才由內部資料產生 ready 狀態；載入中或錯誤時不覆蓋。 */
  let loaded = false
  let page: PageContext | null = null
  /** 已載入的網站（page.site.host）；復原、搜尋條件等以它為 key */
  let host = ''
  let scope: Scope = 'page'
  /** 還沒儲存的新 cookie */
  let newCookie: Cookie | null = null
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

  /** 套用未儲存修改；Partitioned 的 partitionKey 依目前頂層網站產生 */
  const withEdit = (cookie: Cookie, patch: CookiePatch | undefined) => applyPatch(cookie, patch, page!.site.partitionKey)
  const currentUndo = () => (undoRecord?.host === host ? undoRecord : null)
  const readScope = () => reader.read(page!, scope)

  // ---------- 顯示中的 cookie ----------

  /** 瀏覽器裡的值或畫面上的值（含未儲存修改）任一符合搜尋條件就顯示 */
  const matchesSearch = (compiled: CompiledSearch, cookie: Cookie) =>
    matchesCookie(compiled, cookie) || matchesCookie(compiled, withEdit(cookie, list.patchOf(cookieIdentity(cookie))))

  const activeFrozen = () => (frozen?.host === host && frozen.searchKey === searchKeyOf(search, scope) ? frozen : null)

  /** 目前顯示的 cookie（不含新 cookie）：取代後固定結果期間顯示那一批，否則依搜尋條件篩選 */
  const shownCookies = (compiled: CompiledSearch) => {
    const fixed = activeFrozen()
    if (fixed) return list.all.filter((c) => fixed.shown.includes(cookieIdentity(c)))
    return list.all.filter((c) => matchesSearch(compiled, c))
  }

  /** 「刪除全部」的對象：目前顯示的 cookie，排除正在儲存或刪除中的 */
  const deleteAllTargets = (compiled: CompiledSearch) => shownCookies(compiled).filter((c) => !busy.has(cookieIdentity(c)))

  const replacePlan = (compiled: CompiledSearch) =>
    planReplace({ shown: shownCookies(compiled), busy, searchValid: compiled.kind === 'pattern', value: replaceValue, excluded })

  // ---------- 對外狀態 ----------

  const render = () => {
    if (!loaded) return
    const compiled = compileSearch(search)
    set(
      buildReadyState({
        host,
        scope,
        scopeDomain: scopeDomain(page!, scope),
        list,
        newCookie,
        search,
        compiled,
        shown: shownCookies(compiled),
        deletable: deleteAllTargets(compiled),
        plan: replacePlan(compiled),
        excluded,
        replaceValue,
        replacing,
        removingAll,
        frozen: activeFrozen(),
        notice,
        undo: currentUndo(),
        now: clock.now(),
        withEdit,
      }),
    )
  }

  // ---------- 狀態更新 ----------

  const savePending = () => session.savePending(list.pendingEdits)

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
      for (const { target, error } of outcome.failed) list.setError(cookieIdentity(target), error)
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

  /** 瀏覽器的 cookie 變更：自己造成的由寫入流程處理，其餘依範圍套用到清單 */
  cookieStore.onChanged((change) => {
    if (ownWrites.isOwnChange(change) || !loaded || !page) return
    if (!list.applySiteChange(change, inScope(page, scope, change.cookie))) return
    render()
    void savePending()
  })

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
        const [fromBrowser, restored] = await Promise.all([readScope(), session.load(site.host)])
        if (!fromBrowser) return
        host = site.host
        undoRecord = restored.undo
        newCookie = restored.newCookie
        frozen = restored.frozen
        // 搜尋條件只在同一個網站還原，和固定結果一起讓 popup 意外關閉後回到原狀
        search = restored.search
        list.reset(fromBrowser, restored.pending)
        ownWrites.forgetEchoes()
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
        const fromBrowser = await readScope()
        if (!fromBrowser) return
        list.replaceCookies(fromBrowser)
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
        list.clearError(NEW_COOKIE_ID)
        newCookie = withEdit(newCookie, normalizePatch(patch))
        render()
        return void (await session.saveNewCookie(host, newCookie))
      }
      const base = list.find(identity)
      if (!base) return
      list.clearError(identity)
      list.rebase(identity, base, { ...list.patchOf(identity), ...normalizePatch(patch) })
      render()
      await savePending()
    },

    async save(identity) {
      const isNew = identity === NEW_COOKIE_ID
      // 新 cookie 沒有原本的 cookie；既有 cookie 以未儲存修改套在原本的值上
      const base = isNew ? null : (list.find(identity) ?? null)
      const patch = list.patchOf(identity)
      const submitted = isNew ? newCookie : base && patch ? withEdit(base, patch) : null
      if (!submitted || busy.has(identity)) return
      const rule = validateCookie(submitted, base)
      if (rule) {
        list.setError(identity, { kind: 'validation', rule })
        return render()
      }
      busy.add(identity)
      try {
        const predicted = predictedIdentity(submitted)
        const overwritten = predicted === identity ? undefined : list.find(predicted)
        // 復原時寫回原本的與被覆蓋的；寫入前就已存在的身分不需要刪除
        const undoFor = (created: Cookie) =>
          createUndoRecord(
            host,
            { kind: isNew ? 'add' : 'edit', name: base?.name ?? submitted.name },
            [base, overwritten].filter((c): c is Cookie => !!c),
            [created],
            (id) => !!list.find(id),
          )
        const result = await writeWithUndo(undoFor(asStored(submitted)), () => ownWrites.store.set(submitted))
        if (!result.ok) {
          list.setError(identity, { kind: 'rejected', reason: result.reason })
          return render()
        }
        const savedIdentity = cookieIdentity(result.cookie)
        // 用自己的版本覆蓋（或重新建立網站已刪除的）：網站變更標記不再適用
        list.clearSiteChange(identity)
        list.clearSiteChange(savedIdentity)
        if (savedIdentity !== predicted) await recordUndo(undoFor(result.cookie))
        // Cookie 身分改變：新 cookie 已寫入，再刪除原本的
        const oldRemoved = !base || savedIdentity === identity ? { ok: true as const } : await ownWrites.store.remove(base)
        // 固定結果期間存下的新身分（新增或改名）也要留在清單上
        const fixed = activeFrozen()
        if (fixed && !fixed.shown.includes(savedIdentity)) {
          void setFrozen({ ...fixed, shown: [...fixed.shown, savedIdentity] })
        }
        const latest: CookiePatch | undefined = isNew ? (newCookie ?? undefined) : list.patchOf(identity)
        if (isNew) newCookie = null
        list.applySaved({ identity, saved: result.cookie, isNew, oldRemoved, latest })
        notice = { id: ++noticeSeq, kind: isNew ? 'added' : 'saved', name: result.cookie.name, undoable: true }
        render()
        await Promise.all([savePending(), session.saveNewCookie(host, newCookie)])
      } finally {
        busy.delete(identity)
      }
    },

    async discard(identity) {
      list.clearError(identity)
      if (identity === NEW_COOKIE_ID) {
        newCookie = null
        render()
        return void (await session.saveNewCookie(host, null))
      }
      const had = list.dropPending(identity)
      render()
      if (had) await savePending()
    },

    async setSessionCookie(identity, isSession) {
      await api.edit(identity, { expires: isSession ? null : clock.now() + DEFAULT_LIFETIME })
    },

    async remove(identity) {
      if (identity === NEW_COOKIE_ID) return api.discard(identity)
      const target = list.find(identity)
      if (!target || busy.has(identity)) return
      busy.add(identity)
      try {
        const removed = await writeWithUndo(
          createUndoRecord(host, { kind: 'delete', name: target.name }, [target]),
          () => ownWrites.store.remove(target),
        )
        if (!removed.ok) {
          list.setError(identity, { kind: 'deleteRejected', reason: removed.reason })
          return render()
        }
        list.removeDeleted([identity])
        notice = { id: ++noticeSeq, kind: 'deleted', name: target.name, undoable: true }
        render()
        await savePending()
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
          const removed = await ownWrites.store.remove(target)
          return removed.ok ? { ok: true, value: null } : { ok: false, error: { kind: 'deleteRejected', reason: removed.reason } }
        },
        apply: async (outcome) => {
          const deletedIds = outcome.succeeded.map((s) => cookieIdentity(s.target))
          list.removeDeleted(deletedIds)
          const deleted = deletedIds.length
          notice = { id: ++noticeSeq, kind: 'deletedAll', deleted, failed: outcome.failed.length, undoable: deleted > 0 }
          render()
          await savePending()
        },
      })
    },

    async undo() {
      const record = currentUndo()
      if (!record) return
      await recordUndo(null)
      const { failed, total } = await applyUndo(ownWrites.store, record)
      // 受影響的 cookie 已回到操作前的狀態，它們的錯誤不再適用；
      // 搜尋取代只改了 value，其他欄位的未儲存修改仍然有效，其餘操作則一併清除
      const isReplace = record.label.kind === 'replace'
      const restoredById = new Map(record.before.map((c) => [cookieIdentity(c), c]))
      for (const id of affectedIdentities(record)) {
        list.clearError(id)
        const restored = restoredById.get(id)
        if (isReplace && restored) list.rebase(id, restored, withoutValue(list.patchOf(id)))
        else list.dropPending(id)
      }
      if (isReplace && frozen) await setFrozen(null)
      await savePending()
      try {
        const fromBrowser = await readScope()
        if (fromBrowser) list.replaceCookies(fromBrowser)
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
          const result = await ownWrites.store.set(submitted)
          return result.ok
            ? { ok: true, value: result.cookie }
            : { ok: false, error: { kind: 'rejected', reason: result.reason } }
        },
        apply: async (outcome) => {
          for (const { target, value: saved } of outcome.succeeded) {
            const id = cookieIdentity(target)
            list.applyReplaced(id, saved, withoutValue(list.patchOf(id)))
          }
          const replaced = outcome.succeeded.length
          if (replaced) {
            frozen = { host, searchKey, shown: shownBefore, replaced: outcome.succeeded.map((s) => cookieIdentity(s.target)) }
          }
          notice = { id: ++noticeSeq, kind: 'replaced', replaced, failed: outcome.failed.length, undoable: replaced > 0 }
          await Promise.all([session.saveFrozen(frozen), savePending()])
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

    loadPreferences: () => preferences.load(),
    getPreferences: () => preferences.get(),
    subscribePreferences: (listener) => preferences.subscribe(listener),
    setLanguage: (language) => preferences.setLanguage(language),
    setTheme: (theme) => preferences.setTheme(theme),
  }
  return api
}
