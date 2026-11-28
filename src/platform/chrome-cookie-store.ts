import { browser, type Browser } from 'wxt/browser'
import type { Cookie, SameSite } from '../core/cookie'
import type { CookieStore } from '../core/ports'

const SAME_SITE_FROM_CHROME: Record<Browser.cookies.SameSiteStatus, SameSite> = {
  no_restriction: 'None',
  lax: 'Lax',
  strict: 'Strict',
  unspecified: 'Unspecified',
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
}
