import { getDomain } from 'tldts'

const RESTRICTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com'])

/** 目前分頁所屬的網站資訊。 */
export interface PageSite {
  /** 分頁 URL 的 hostname；「目前頁面」與復原、搜尋條件等都以它區分網站 */
  host: string
  /** eTLD+1（含 github.io 這類私有後綴）；IP 與 localhost 沒有 eTLD+1，直接用 hostname */
  site: string
  /** schemeful site，例如 `https://example.com`；作為 Partitioned cookie 的 partitionKey.topLevelSite */
  topLevelSite: string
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
  return { host, site, topLevelSite: `${parsed.protocol}//${site}` }
}
