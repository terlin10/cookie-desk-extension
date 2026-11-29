import type { Cookie, PartitionKey } from './cookie'
import type { CookieQuery } from './ports'

/** Chrome 一般視窗的 cookie store */
export const DEFAULT_STORE_ID = '0'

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
const sentTo = (u: URL, c: Cookie) =>
  domainMatches(u.hostname, c) && pathMatches(u.pathname, c.path) && (!c.secure || u.protocol === 'https:')

/** 整個網站：domain 等於該網域或是它的子網域（和 chrome.cookies.getAll 的 domain 條件相同）。 */
const underDomain = (domain: string, c: Cookie) => {
  const d = c.domain.replace(/^\./, '')
  return d === domain || d.endsWith(`.${domain}`)
}

/** Partitioned cookie 只在指定了同一個頂層網站的分區時符合，不論網域。 */
const inPartition = (c: Cookie, key: PartitionKey | undefined) => c.partitionKey?.topLevelSite === key?.topLevelSite

/** 這筆 cookie 是否在查詢的範圍內；語意和 `CookieStore.getAll` 相同，用來判斷變更事件是否屬於目前範圍。 */
export function matchesQuery(c: Cookie, query: CookieQuery): boolean {
  if (c.storeId !== (query.storeId ?? DEFAULT_STORE_ID)) return false
  if (c.partitionKey) return inPartition(c, query.partitionKey)
  return 'url' in query ? sentTo(new URL(query.url), c) : underDomain(query.domain, c)
}
