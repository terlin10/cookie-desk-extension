import { sameCookie, type Cookie } from './cookie'
import type { SiteChange } from './workbench-types'

/** 網站變更對清單的處理方式 */
export type SiteChangeAction =
  /** 不影響清單：範圍外且不在清單上，或內容和清單上的相同 */
  | { kind: 'ignore' }
  /** 沒有未儲存修改的 cookie 被刪除（或移出範圍）：從清單移除 */
  | { kind: 'remove' }
  /** 有未儲存修改的 cookie 被刪除：留在清單上，標上「網站已刪除」 */
  | { kind: 'markRemoved' }
  /** 新增或更新：換成網站的新值；有未儲存修改時，依新值重算並標上「網站已更新」 */
  | { kind: 'upsert'; cookie: Cookie }

/**
 * 決定一筆網站變更（不是自己造成的）怎麼套用到清單（純函式）。
 * removed 包含被刪除與移出範圍（例如改成 Secure 後不再送往目前頁面）。
 */
export function decideSiteChange(input: {
  removed: boolean
  cookie: Cookie
  existing: Cookie | undefined
  hasPendingEdit: boolean
  siteChange: SiteChange | undefined
}): SiteChangeAction {
  const { removed, cookie, existing, hasPendingEdit, siteChange } = input
  if (removed) {
    if (!existing) return { kind: 'ignore' }
    return hasPendingEdit ? { kind: 'markRemoved' } : { kind: 'remove' }
  }
  // 網站重新建立了先前刪除的、內容相同的 cookie，仍要清掉「網站已刪除」並重算
  if (existing && sameCookie(existing, cookie) && !siteChange) return { kind: 'ignore' }
  return { kind: 'upsert', cookie }
}
