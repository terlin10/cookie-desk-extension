import { describe, expect, it } from 'vitest'
import { createWorkbench, type AttributeTag, type WorkbenchState } from './workbench'
import { FakeCookieStore, FakeSettingsStorage, FixedClock, makeCookie } from './testing/fakes'

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const PAGE = 'https://app.example.com/dashboard'

function setup(cookies = [makeCookie({ name: 'a' })]) {
  const store = new FakeCookieStore(cookies)
  const wb = createWorkbench({ cookieStore: store, clock: new FixedClock(NOW), storage: new FakeSettingsStorage() })
  return { store, wb }
}

function ready(state: WorkbenchState) {
  if (state.status !== 'ready') throw new Error(`預期 ready，實際是 ${state.status}`)
  return state
}

const tagKinds = (tags: AttributeTag[]) => tags.map((t) => t.kind)

describe('Cookie 工作台：唯讀清單', () => {
  it('列出目前頁面會送出的 cookie，包含上層網域的 cookie', async () => {
    const { wb } = setup([
      makeCookie({ name: 'own', domain: 'app.example.com', hostOnly: true }),
      makeCookie({ name: 'parent', domain: '.example.com', hostOnly: false }),
      makeCookie({ name: 'sibling', domain: 'admin.example.com', hostOnly: true }),
      makeCookie({ name: 'other-path', path: '/admin' }),
      makeCookie({ name: 'other-site', domain: 'example.org' }),
    ])

    await wb.load({ url: PAGE })

    const state = ready(wb.getState())
    expect(state.host).toBe('app.example.com')
    expect(state.cookies.map((v) => v.cookie.name)).toEqual(['own', 'parent'])
  })

  it('每筆 cookie 帶有 name、value 與完整的屬性 tag', async () => {
    const { wb } = setup([
      makeCookie({
        name: 'session_id',
        value: 'abc',
        domain: 'app.example.com',
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
        hostOnly: true,
      }),
    ])

    await wb.load({ url: PAGE })

    const [view] = ready(wb.getState()).cookies
    expect(view?.cookie.name).toBe('session_id')
    expect(view?.cookie.value).toBe('abc')
    expect(view?.tags).toEqual([
      { kind: 'domain', value: 'app.example.com', emphasis: false },
      { kind: 'path', value: '/', emphasis: false },
      { kind: 'expires', expiry: { state: 'session' }, at: null, emphasis: false },
      { kind: 'httpOnly', emphasis: true },
      { kind: 'secure', emphasis: true },
      { kind: 'sameSite', value: 'Strict', emphasis: false },
      { kind: 'hostOnly', emphasis: false },
      { kind: 'size', bytes: 13, emphasis: false },
    ])
  })

  it('沒有開啟的旗標不會出現 tag', async () => {
    const { wb } = setup([makeCookie({ name: 'plain', hostOnly: false, domain: '.example.com' })])

    await wb.load({ url: PAGE })

    const kinds = tagKinds(ready(wb.getState()).cookies[0]!.tags)
    expect(kinds).not.toContain('httpOnly')
    expect(kinds).not.toContain('secure')
    expect(kinds).not.toContain('hostOnly')
    expect(kinds).not.toContain('partitioned')
  })

  it('SameSite 未指定時，以 Lax 顯示', async () => {
    const { wb } = setup([makeCookie({ name: 'u', sameSite: 'Unspecified' })])

    await wb.load({ url: PAGE })

    const tag = ready(wb.getState()).cookies[0]!.tags.find((t) => t.kind === 'sameSite')
    expect(tag).toEqual({ kind: 'sameSite', value: 'Lax', emphasis: false })
  })

  it('size 以 UTF-8 位元組計算 name 與 value', async () => {
    const { wb } = setup([makeCookie({ name: 'lang', value: '正體' })])

    await wb.load({ url: PAGE })

    const tag = ready(wb.getState()).cookies[0]!.tags.find((t) => t.kind === 'size')
    expect(tag).toEqual({ kind: 'size', bytes: 4 + 6, emphasis: false })
  })

  it.each([
    ['Session', null, { state: 'session' }],
    ['已過期', NOW - MIN, { state: 'expired' }],
    ['分鐘', NOW + 5 * MIN, { state: 'remaining', value: 5, unit: 'minute' }],
    ['不到一分鐘仍顯示 1 分鐘', NOW + 10_000, { state: 'remaining', value: 1, unit: 'minute' }],
    ['小時', NOW + 3 * HOUR, { state: 'remaining', value: 3, unit: 'hour' }],
    ['天', NOW + 7 * DAY, { state: 'remaining', value: 7, unit: 'day' }],
    ['月', NOW + 90 * DAY, { state: 'remaining', value: 3, unit: 'month' }],
    ['年', NOW + 800 * DAY, { state: 'remaining', value: 2, unit: 'year' }],
  ])('到期時間的相對描述：%s', async (_label, expires, expected) => {
    const { wb } = setup([makeCookie({ name: 'e', expires })])

    await wb.load({ url: PAGE })

    const tag = ready(wb.getState()).cookies[0]!.tags.find((t) => t.kind === 'expires')
    expect(tag).toEqual({ kind: 'expires', expiry: expected, at: expires, emphasis: false })
  })

  it.each([
    'chrome://extensions',
    'chrome-extension://abc/popup.html',
    'about:blank',
    'file:///Users/me/index.html',
    'https://chromewebstore.google.com/detail/xyz',
    '',
  ])('受限頁面（%s）顯示空狀態，不讀取 cookie', async (url) => {
    const { wb, store } = setup()

    await wb.load({ url })

    expect(wb.getState()).toEqual({ status: 'restricted' })
    expect(store.getAllCalls).toBe(0)
  })

  it('讀取失敗時回報錯誤', async () => {
    const { wb, store } = setup()
    store.failNextGetAll = new Error('boom')

    await wb.load({ url: PAGE })

    expect(wb.getState()).toEqual({ status: 'error', message: 'boom' })
  })

  it('訂閱者會收到 loading 與 ready 狀態', async () => {
    const { wb } = setup()
    const seen: string[] = []
    wb.subscribe((s) => seen.push(s.status))

    await wb.load({ url: PAGE })

    expect(seen).toEqual(['loading', 'ready'])
  })

  it('只讀取指定 storeId 的 cookie（無痕視窗）', async () => {
    const { wb } = setup([
      makeCookie({ name: 'normal', storeId: '0' }),
      makeCookie({ name: 'incognito', storeId: '1' }),
    ])

    await wb.load({ url: PAGE, storeId: '1' })

    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toEqual(['incognito'])
  })
})
