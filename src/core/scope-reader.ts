import type { Cookie } from './cookie'
import { matchesQuery } from './cookie-query'
import type { PageSite } from './page'
import type { CookieQuery, CookieStore, PageCookieQuery } from './ports'
import type { Scope } from './workbench-types'

/** popup 所在的瀏覽器分頁：載入時的 URL 與 storeId，以及由 URL 算出的網站資訊 */
export interface PageContext {
  query: PageCookieQuery
  site: PageSite
}

/** 讀取期間瀏覽器狀態一直改變時，最多重新讀取的次數 */
const MAX_REFETCH = 2

/** 範圍的查詢條件：範圍內的 cookie，加上目前頂層網站分區內的 Partitioned cookie */
function scopeQuery({ query: tab, site }: PageContext, scope: Scope): CookieQuery {
  const common = { ...(tab.storeId ? { storeId: tab.storeId } : {}), partitionKey: site.partitionKey }
  return scope === 'site' ? { domain: site.site, ...common } : { url: tab.url, ...common }
}

/** 這筆 cookie 是否在範圍內（判斷網站變更事件用；和讀取的條件相同） */
export const inScope = (page: PageContext, scope: Scope, cookie: Cookie) => matchesQuery(cookie, scopeQuery(page, scope))

/** 範圍對應的網域：目前頁面是分頁的 hostname，整個網站是 eTLD+1 */
export const scopeDomain = ({ site }: PageContext, scope: Scope) => (scope === 'site' ? site.site : site.host)

/**
 * 範圍讀取：較晚開始的讀取完成（或失敗）後，較早的結果不再套用；
 * 讀取期間瀏覽器狀態有改變時，讀到的清單可能已過期，重新讀取。
 */
export function createScopeReader(cookieStore: CookieStore, watchChanges: () => () => boolean) {
  let seq = 0
  return {
    /** 依範圍讀取 cookie；被較新的讀取取代時回傳 null */
    async read(page: PageContext, scope: Scope): Promise<Cookie[] | null> {
      const mine = ++seq
      for (let attempt = 0; ; attempt++) {
        const changed = watchChanges()
        let result: Cookie[]
        try {
          result = await cookieStore.getAll(scopeQuery(page, scope))
        } catch (e) {
          if (mine !== seq) return null
          throw e
        }
        if (mine !== seq) return null
        if (!changed() || attempt >= MAX_REFETCH) return result
      }
    },
  }
}
