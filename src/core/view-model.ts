import { cookieIdentity, type Cookie } from './cookie'
import { predictedIdentity, type CookiePatch } from './cookie-patch'
import type { CookieList } from './cookie-list'
import type { ReplacePlan } from './replace-plan'
import { valueMatchRanges, type CompiledSearch, type SearchCriteria } from './search'
import type { FrozenResults } from './session-state'
import { tagsOf } from './tags'
import type { UndoRecord } from './undo'
import { decodeValue } from './value-decoding'
import { NEW_COOKIE_ID, type CookieView, type Notice, type Scope, type WorkbenchState } from './workbench-types'

/** 組裝對外狀態所需的快照；顯示中的 cookie、刪除全部對象、取代計畫由工作台算好傳入 */
export interface ViewSnapshot {
  host: string
  scope: Scope
  scopeDomain: string
  list: CookieList
  newCookie: Cookie | null
  search: SearchCriteria
  compiled: CompiledSearch
  /** 目前顯示的 cookie（不含新 cookie） */
  shown: readonly Cookie[]
  /** 「刪除全部」的對象 */
  deletable: readonly Cookie[]
  plan: ReplacePlan
  excluded: ReadonlySet<string>
  replaceValue: string
  replacing: boolean
  removingAll: boolean
  /** 目前有效的固定結果 */
  frozen: FrozenResults | null
  notice: Notice | null
  /** 目前網站可以復原的操作 */
  undo: UndoRecord | null
  now: number
  /** 套用未儲存修改（Partitioned 的 partitionKey 依目前頂層網站產生） */
  withEdit: (cookie: Cookie, patch: CookiePatch | undefined) => Cookie
}

/** 由快照組出 ready 狀態（純函式） */
export function buildReadyState(s: ViewSnapshot): WorkbenchState {
  const { list, compiled, plan, frozen } = s
  const identities = new Set(list.all.map(cookieIdentity))
  const candidates = new Set(plan.candidates.map(cookieIdentity))

  const toView = (cookie: Cookie, isNew: boolean): CookieView => {
    const identity = isNew ? NEW_COOKIE_ID : cookieIdentity(cookie)
    const patch = isNew ? undefined : list.patchOf(identity)
    const withPendingEdit = s.withEdit(cookie, patch)
    const predicted = predictedIdentity(withPendingEdit)
    const changesIdentity = isNew || (!!patch && predicted !== identity)
    const decoding = decodeValue(withPendingEdit.value, s.now)
    return {
      identity,
      cookie,
      withPendingEdit,
      hasPendingEdit: isNew || !!patch,
      siteChange: isNew ? null : list.siteChangeOf(identity),
      isNew,
      valueMatches: isNew ? [] : valueMatchRanges(compiled, withPendingEdit.value),
      replace: candidates.has(identity)
        ? { included: !s.excluded.has(identity), willChange: cookie.value !== s.replaceValue, newValue: s.replaceValue }
        : null,
      replaced: !!frozen?.replaced.includes(identity),
      replacesCookie: !isNew && changesIdentity,
      overwritesExisting: changesIdentity && identities.has(predicted),
      error: list.errorOf(identity),
      decoding,
      tags: tagsOf(withPendingEdit, s.now, decoding),
    }
  }

  const views = s.shown.map((cookie) => toView(cookie, false)).sort((a, b) => a.cookie.name.localeCompare(b.cookie.name))
  const matchedCount = views.length
  if (s.newCookie) views.unshift(toView(s.newCookie, true))

  const replaceNames = plan.targets.map((c) => c.name)
  const filtering = compiled.kind === 'pattern'
  return {
    status: 'ready',
    host: s.host,
    scope: s.scope,
    scopeDomain: s.scopeDomain,
    cookies: views,
    savedCount: list.savedCount,
    matchedCount,
    search: s.search,
    filtering,
    searchError: compiled.kind === 'invalid' ? compiled.message : null,
    replace: {
      available: filtering,
      value: s.replaceValue,
      targets: replaceNames,
      inProgress: s.replacing,
      canReplace: replaceNames.length > 0 && !s.replacing,
    },
    deleteAll: {
      count: s.deletable.length,
      withPendingEdits: s.deletable.filter((c) => list.hasPendingEdit(cookieIdentity(c))).length,
      filtering,
      query: s.search.query,
      scope: s.scope,
      inProgress: s.removingAll,
    },
    notice: s.notice,
    undo: s.undo?.label ?? null,
    showUndoBanner: !!s.undo && !s.notice,
  }
}
