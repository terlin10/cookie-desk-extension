import { cookieIdentity, type Cookie } from './cookie'
import { editableFields, withoutUnchanged, type CookiePatch } from './cookie-patch'
import type { RemoveResult } from './ports'
import { decideSiteChange } from './site-change'
import type { SiteChange, WriteError } from './workbench-types'

/**
 * 清單上每筆 cookie 的狀態：瀏覽器裡的值（基準值）、未儲存修改、網站變更標記、寫入錯誤，都以 Cookie 身分為 key。
 *
 * 規則集中在這裡：
 * - 未儲存修改以基準值重算，和基準值相同的欄位不算修改；沒有剩下的欄位就清除。
 * - 清除修改時一併清除網站變更標記；網站已刪除的 cookie 沒有修改之後，就從清單移除。
 * - 網站已刪除的 cookie 不算進瀏覽器裡的筆數。
 */
export class CookieList {
  private cookies: Cookie[] = []
  private readonly pending = new Map<string, CookiePatch>()
  private readonly siteChanges = new Map<string, SiteChange>()
  private readonly errors = new Map<string, WriteError>()

  // ---------- 讀取 ----------

  get all(): readonly Cookie[] {
    return this.cookies
  }

  find(identity: string): Cookie | undefined {
    return this.cookies.find((c) => cookieIdentity(c) === identity)
  }

  has(identity: string): boolean {
    return !!this.find(identity)
  }

  patchOf(identity: string): CookiePatch | undefined {
    return this.pending.get(identity)
  }

  hasPendingEdit(identity: string): boolean {
    return this.pending.has(identity)
  }

  /** 有未儲存修改時，網站對它的變更 */
  siteChangeOf(identity: string): SiteChange | null {
    return this.pending.has(identity) ? (this.siteChanges.get(identity) ?? null) : null
  }

  errorOf(identity: string): WriteError | null {
    return this.errors.get(identity) ?? null
  }

  /** 瀏覽器裡的 cookie 數量（網站已刪除、只因有修改而留著的不算） */
  get savedCount(): number {
    return this.cookies.filter((c) => this.siteChanges.get(cookieIdentity(c)) !== 'removed').length
  }

  /** 全部的未儲存修改（存進 session 區用） */
  get pendingEdits(): ReadonlyMap<string, CookiePatch> {
    return this.pending
  }

  // ---------- 整批載入 ----------

  /** 重新載入：換上瀏覽器的清單，還原 session 區的未儲存修改並以新的基準值重算；錯誤與網站變更標記清除 */
  reset(cookies: Cookie[], restoredPending: Record<string, CookiePatch>) {
    this.cookies = cookies
    this.errors.clear()
    this.pending.clear()
    this.siteChanges.clear()
    for (const [identity, patch] of Object.entries(restoredPending)) this.pending.set(identity, patch)
    for (const cookie of cookies) {
      const identity = cookieIdentity(cookie)
      const patch = this.pending.get(identity)
      if (patch) this.rebase(identity, cookie, patch)
    }
  }

  /** 換上重新讀取的清單（切換範圍、復原後）；未儲存修改等狀態保留 */
  replaceCookies(cookies: Cookie[]) {
    this.cookies = cookies
  }

  // ---------- 未儲存修改 ----------

  /** 以 base 為基準重新計算未儲存修改；和 base 相同的欄位不算修改 */
  rebase(identity: string, base: Cookie, patch: CookiePatch) {
    const effective = withoutUnchanged(base, patch)
    if (Object.keys(effective).length) this.pending.set(identity, effective)
    else this.dropPending(identity)
  }

  /** 清除未儲存修改與網站變更標記；網站已刪除的 cookie 沒有修改之後，就從清單移除。回傳原本是否有修改 */
  dropPending(identity: string): boolean {
    if (this.siteChanges.get(identity) === 'removed') this.cookies = this.cookies.filter((c) => cookieIdentity(c) !== identity)
    this.siteChanges.delete(identity)
    return this.pending.delete(identity)
  }

  /** 用自己的版本覆蓋（或重新建立網站已刪除的）：網站變更標記不再適用 */
  clearSiteChange(identity: string) {
    this.siteChanges.delete(identity)
  }

  // ---------- 錯誤 ----------

  setError(identity: string, error: WriteError) {
    this.errors.set(identity, error)
  }

  clearError(identity: string) {
    this.errors.delete(identity)
  }

  // ---------- 寫入結果 ----------

  /**
   * 儲存成功後更新清單：原本那筆換成新的（舊的刪除失敗則兩筆並存），被新 cookie 覆蓋的另一筆移除；
   * 寫入期間又有的新修改（latest），以剛存下的值為基準，移到新的 Cookie 身分上保留。
   */
  applySaved(options: { identity: string; saved: Cookie; isNew: boolean; oldRemoved: RemoveResult; latest: CookiePatch | undefined }) {
    const { identity, saved, isNew, oldRemoved, latest } = options
    const savedIdentity = cookieIdentity(saved)
    this.cookies = this.cookies.flatMap((c) => {
      const id = cookieIdentity(c)
      if (id === identity) return oldRemoved.ok ? [saved] : [c, saved]
      return id === savedIdentity ? [] : [c]
    })
    if (isNew) this.cookies.push(saved)
    this.dropPending(identity)
    this.dropPending(savedIdentity)
    this.errors.delete(savedIdentity)
    if (latest) this.rebase(savedIdentity, saved, editableFields(latest))
    if (oldRemoved.ok) this.errors.delete(identity)
    else this.errors.set(identity, { kind: 'rejected', reason: oldRemoved.reason })
  }

  /** 刪除成功後，從清單移除，連同未儲存修改與錯誤 */
  removeDeleted(identities: Iterable<string>) {
    const ids = new Set(identities)
    for (const id of ids) {
      this.dropPending(id)
      this.errors.delete(id)
    }
    this.cookies = this.cookies.filter((c) => !ids.has(cookieIdentity(c)))
  }

  /** 搜尋取代成功的一筆：換成存下的值；value 的未儲存修改被取代結果蓋過，其他欄位保留 */
  applyReplaced(identity: string, saved: Cookie, remainingPatch: CookiePatch) {
    this.cookies = this.cookies.map((c) => (cookieIdentity(c) === identity ? saved : c))
    this.errors.delete(identity)
    this.rebase(identity, saved, remainingPatch)
  }

  // ---------- 網站同步 ----------

  /**
   * 套用一筆網站變更（不是自己造成的）。inScope 為 false 時視同刪除。回傳清單是否有變化。
   */
  applySiteChange(change: { removed: boolean; cookie: Cookie }, inScope: boolean): boolean {
    const identity = cookieIdentity(change.cookie)
    const existing = this.find(identity)
    const action = decideSiteChange({
      removed: change.removed || !inScope,
      cookie: change.cookie,
      existing,
      hasPendingEdit: this.pending.has(identity),
      siteChange: this.siteChanges.get(identity),
    })
    switch (action.kind) {
      case 'ignore':
        return false
      case 'markRemoved':
        this.siteChanges.set(identity, 'removed')
        return true
      case 'remove':
        this.cookies = this.cookies.filter((c) => c !== existing)
        this.errors.delete(identity)
        return true
      case 'upsert': {
        this.cookies = existing ? this.cookies.map((c) => (c === existing ? action.cookie : c)) : [...this.cookies, action.cookie]
        const patch = this.pending.get(identity)
        if (patch) {
          this.siteChanges.delete(identity)
          this.rebase(identity, action.cookie, patch)
          if (this.pending.has(identity)) this.siteChanges.set(identity, 'updated')
        }
        return true
      }
    }
  }
}
