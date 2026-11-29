import { getDomain } from 'tldts'
import type { PartitionKey } from './cookie'

const RESTRICTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com'])

/** popup 所在分頁所屬的網站資訊。 */
export interface PageSite {
  /** 分頁 URL 的 hostname；復原、搜尋條件、新 cookie 等狀態以它為 key 區分 */
  host: string
  /** eTLD+1（含 github.io 這類私有後綴）；IP 與 localhost 沒有 eTLD+1，直接用 hostname */
  site: string
  /** 目前頂層網站的分區：topLevelSite 是 schemeful site，例如 `https://example.com` */
  partitionKey: PartitionKey
}

/** 只有一般的 http(s) 網頁能存取 cookie；擴充功能商店也被 Chrome 封鎖。回傳 null 表示受限頁面。 */
export function pageSite(url: string): PageSite | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (RESTRICTED_HOSTS.has(parsed.hostname)) return null
  const host = parsed.hostname
  const site = getDomain(host, { allowPrivateDomains: true }) ?? host
  return { host, site, partitionKey: { topLevelSite: `${parsed.protocol}//${site}` } }
}
