import { browser, type Browser } from 'wxt/browser'
import type { Cookie, SameSite } from '../core/cookie'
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
    ...(c.partitionKey ? { partitionKey: { topLevelSite: c.partitionKey.topLevelSite } } : {}),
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
    ...(c.partitionKey?.topLevelSite ? { partitionKey: { topLevelSite: c.partitionKey.topLevelSite } } : {}),
  }
}

/** `chrome.cookies` 的正式實作。 */
export const chromeCookieStore: CookieStore = {
  async getAll({ url, storeId }) {
    const cookies = await browser.cookies.getAll({ url, ...(storeId ? { storeId } : {}) })
    return cookies.map(fromChromeCookie)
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
    try {
      const removed = await browser.cookies.remove({
        url: cookieUrl(cookie),
        name: cookie.name,
        storeId: cookie.storeId,
        ...(cookie.partitionKey ? { partitionKey: { topLevelSite: cookie.partitionKey.topLevelSite } } : {}),
      })
      if (removed) return { ok: true }
      return { ok: false, reason: browser.runtime.lastError?.message ?? null }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    }
  },
}
