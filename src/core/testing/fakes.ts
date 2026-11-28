import type { Cookie } from '../cookie'
import type { Clock, CookieStore, PageCookieQuery } from '../ports'

export const DEFAULT_STORE_ID = '0'

/** 建立測試用 cookie，只需要指定和情境有關的欄位。 */
export function makeCookie(overrides: Partial<Cookie> & Pick<Cookie, 'name'>): Cookie {
  return {
    value: '',
    domain: 'app.example.com',
    path: '/',
    expires: null,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax',
    hostOnly: true,
    partitioned: false,
    storeId: DEFAULT_STORE_ID,
    ...overrides,
  }
}

function domainMatches(host: string, c: Cookie): boolean {
  const domain = c.domain.replace(/^\./, '')
  return c.hostOnly ? host === domain : host === domain || host.endsWith(`.${domain}`)
}

function pathMatches(path: string, cookiePath: string): boolean {
  if (path === cookiePath) return true
  if (!path.startsWith(cookiePath)) return false
  return cookiePath.endsWith('/') || path[cookiePath.length] === '/'
}

/** 記憶體版 CookieStore：依 RFC 6265 的 domain／path／secure 規則模擬「該 URL 會送出的 cookie」。 */
export class FakeCookieStore implements CookieStore {
  cookies: Cookie[]
  failNextGetAll: Error | null = null
  getAllCalls = 0

  constructor(cookies: Cookie[] = []) {
    this.cookies = cookies
  }

  async getAll({ url, storeId = DEFAULT_STORE_ID }: PageCookieQuery): Promise<Cookie[]> {
    this.getAllCalls++
    if (this.failNextGetAll) {
      const err = this.failNextGetAll
      this.failNextGetAll = null
      throw err
    }
    const u = new URL(url)
    return this.cookies
      .filter(
        (c) =>
          c.storeId === storeId &&
          domainMatches(u.hostname, c) &&
          pathMatches(u.pathname, c.path) &&
          (!c.secure || u.protocol === 'https:'),
      )
      .map((c) => ({ ...c }))
  }
}

export class FixedClock implements Clock {
  constructor(private time: number) {}
  now() {
    return this.time
  }
  set(time: number) {
    this.time = time
  }
}
