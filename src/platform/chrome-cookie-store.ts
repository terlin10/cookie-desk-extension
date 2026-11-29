import { browser, type Browser } from 'wxt/browser'
import { cookieIdentity, type Cookie, type PartitionKey, type SameSite } from '../core/cookie'
import type { CookieStore } from '../core/ports'

const SAME_SITE_FROM_CHROME: Record<Browser.cookies.SameSiteStatus, SameSite> = {
  no_restriction: 'None',
  lax: 'Lax',
  strict: 'Strict',
  unspecified: 'Unspecified',
}

const SAME_SITE_TO_CHROME: Record<SameSite, `${Browser.cookies.SameSiteStatus}`> = {
  None: 'no_restriction',
  Lax: 'lax',
  Strict: 'strict',
  Unspecified: 'unspecified',
}

function toChromePartitionKey(key: PartitionKey): Browser.cookies.CookiePartitionKey {
  return {
    topLevelSite: key.topLevelSite,
    ...(key.hasCrossSiteAncestor === undefined ? {} : { hasCrossSiteAncestor: key.hasCrossSiteAncestor }),
  }
}

function fromChromePartitionKey(key: Browser.cookies.CookiePartitionKey): PartitionKey {
  return {
    topLevelSite: key.topLevelSite!,
    ...(key.hasCrossSiteAncestor === undefined ? {} : { hasCrossSiteAncestor: key.hasCrossSiteAncestor }),
  }
}

/** `chrome.cookies.set` 需要一個能對應到這個 cookie 的 URL。 */
function cookieUrl(c: Cookie): string {
  return `http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path}`
}

function toChromeSetDetails(c: Cookie): Browser.cookies.SetDetails {
  return {
    url: cookieUrl(c),
    name: c.name,
    value: c.value,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: SAME_SITE_TO_CHROME[c.sameSite],
    storeId: c.storeId,
    // HostOnly 的 cookie 不能帶 domain，否則會變成可送往子網域的 cookie
    ...(c.hostOnly ? {} : { domain: c.domain }),
    ...(c.expires === null ? {} : { expirationDate: c.expires / 1000 }),
    ...(c.partitionKey ? { partitionKey: toChromePartitionKey(c.partitionKey) } : {}),
  }
}

export function fromChromeCookie(c: Browser.cookies.Cookie): Cookie {
  return {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    expires: c.session || c.expirationDate === undefined ? null : Math.round(c.expirationDate * 1000),
    httpOnly: c.httpOnly,
    secure: c.secure,
    sameSite: SAME_SITE_FROM_CHROME[c.sameSite],
    hostOnly: c.hostOnly,
    partitioned: c.partitionKey !== undefined,
    storeId: c.storeId,
    ...(c.partitionKey?.topLevelSite ? { partitionKey: fromChromePartitionKey(c.partitionKey) } : {}),
  }
}

/** `chrome.cookies` 的正式實作。 */
export const chromeCookieStore: CookieStore = {
  async getAll({ partitionKey, ...query }) {
    // 範圍條件（url／domain）只篩選非 Partitioned 的 cookie；分區內的 Partitioned cookie 不論網域都要列出，
    // 所以分開查詢，再依 Cookie 身分合併
    const [unpartitioned, partitioned] = await Promise.all([
      browser.cookies.getAll(query),
      partitionKey
        ? browser.cookies.getAll({ ...(query.storeId ? { storeId: query.storeId } : {}), partitionKey: toChromePartitionKey(partitionKey) })
        : [],
    ])
    const byIdentity = new Map<string, Cookie>()
    for (const c of [...unpartitioned, ...partitioned.filter((p) => p.partitionKey)].map(fromChromeCookie)) {
      byIdentity.set(cookieIdentity(c), c)
    }
    return [...byIdentity.values()]
  },
  async set(cookie) {
    try {
      const saved = await browser.cookies.set(toChromeSetDetails(cookie))
      if (saved) return { ok: true, cookie: fromChromeCookie(saved) }
      return { ok: false, reason: browser.runtime.lastError?.message ?? null }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    }
  },
  async remove(cookie) {
    // chrome.cookies.remove 只能用「URL + name」指定，分不清 HostOnly 與帶前導點 domain 的同名 cookie，
    // 可能刪到剛寫入的新 cookie。改用完整的 Cookie 身分寫入一個已過期的 cookie，只讓這一個失效。
    try {
      await browser.cookies.set({ ...toChromeSetDetails(cookie), value: '', expirationDate: 1 })
      const sameName = await browser.cookies.getAll({
        name: cookie.name,
        storeId: cookie.storeId,
        ...(cookie.partitionKey ? { partitionKey: toChromePartitionKey(cookie.partitionKey) } : {}),
      })
      const identity = cookieIdentity(cookie)
      if (sameName.some((c) => cookieIdentity(fromChromeCookie(c)) === identity)) {
        return { ok: false, reason: browser.runtime.lastError?.message ?? null }
      }
      return { ok: true }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    }
  },
  onChanged(listener) {
    const handler = ({ removed, cookie, cause }: Browser.cookies.CookieChangeInfo) => {
      // 覆寫時 Chrome 先送出一筆 cause 為 overwrite 的移除，再送出新值；只轉送新值
      if (removed && cause === 'overwrite') return
      listener({ removed, cookie: fromChromeCookie(cookie) })
    }
    browser.cookies.onChanged.addListener(handler)
    return () => browser.cookies.onChanged.removeListener(handler)
  },
}
