import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { PAGE, ready, setup } from './testing/harness'

const names = (state: ReturnType<typeof ready>) => state.cookies.map((v) => v.cookie.name)

const SITE_COOKIES = [
  makeCookie({ name: 'own', domain: 'app.example.com', hostOnly: true }),
  makeCookie({ name: 'parent', domain: '.example.com', hostOnly: false }),
  makeCookie({ name: 'sibling', domain: 'admin.example.com', hostOnly: true }),
  makeCookie({ name: 'deep', domain: '.api.admin.example.com', hostOnly: false, path: '/v1' }),
  makeCookie({ name: 'other-site', domain: 'example.org' }),
  makeCookie({ name: 'lookalike', domain: 'notexample.com' }),
]

describe('Cookie 工作台：範圍', () => {
  it('預設是目前頁面，切到整個網站後列出 eTLD+1 底下所有子網域的 cookie 與筆數', async () => {
    const { wb } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    expect(ready(wb.getState())).toMatchObject({ scope: 'page', scopeDomain: 'app.example.com' })
    expect(names(ready(wb.getState()))).toEqual(['own', 'parent'])

    await wb.setScope('site')

    const state = ready(wb.getState())
    expect(state.scope).toBe('site')
    expect(state.scopeDomain).toBe('example.com')
    expect(names(state)).toEqual(['deep', 'own', 'parent', 'sibling'])
    expect(state.savedCount).toBe(4)
  })

  it('切回目前頁面時，清單和筆數回到目前頁面的 cookie', async () => {
    const { wb } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    await wb.setScope('site')

    await wb.setScope('page')

    const state = ready(wb.getState())
    expect(names(state)).toEqual(['own', 'parent'])
    expect(state.savedCount).toBe(2)
  })

  it('多段公開後綴以 eTLD+1 為整個網站', async () => {
    const { wb } = setup([
      makeCookie({ name: 'shop', domain: 'shop.example.co.uk' }),
      makeCookie({ name: 'blog', domain: 'blog.example.co.uk' }),
      makeCookie({ name: 'other', domain: 'other.co.uk' }),
    ])
    await wb.load({ url: 'https://shop.example.co.uk/' })

    await wb.setScope('site')

    expect(names(ready(wb.getState()))).toEqual(['blog', 'shop'])
  })

  it('整個網站只讀取目前分頁 storeId 的 cookie（無痕視窗）', async () => {
    const { wb } = setup([
      makeCookie({ name: 'normal', domain: 'admin.example.com', storeId: '0' }),
      makeCookie({ name: 'incognito', domain: 'admin.example.com', storeId: '1' }),
    ])
    await wb.load({ url: PAGE, storeId: '1' })

    await wb.setScope('site')

    expect(names(ready(wb.getState()))).toEqual(['incognito'])
  })

  it('一併列出目前頂層網站分區內的 Partitioned cookie，並帶有 Partitioned tag', async () => {
    const chips = (name: string, topLevelSite: string, domain = 'app.example.com') =>
      makeCookie({ name, domain, secure: true, partitioned: true, partitionKey: { topLevelSite } })
    const { wb } = setup([
      makeCookie({ name: 'plain' }),
      chips('chips', 'https://example.com'),
      chips('chips-sibling', 'https://example.com', 'admin.example.com'),
      chips('embed', 'https://example.com', 'widget.embed.com'),
      chips('other-partition', 'https://other.com'),
    ])
    await wb.load({ url: PAGE })

    // 分區內的 Partitioned cookie 不論網域都列出，包含第三方嵌入內容寫入的
    let state = ready(wb.getState())
    expect(names(state)).toEqual(['chips', 'chips-sibling', 'embed', 'plain'])
    expect(state.cookies[0]?.tags).toContainEqual({ kind: 'partitioned', emphasis: true })
    expect(state.savedCount).toBe(4)

    await wb.setScope('site')

    state = ready(wb.getState())
    expect(names(state)).toEqual(['chips', 'chips-sibling', 'embed', 'plain'])
    expect(state.savedCount).toBe(4)
  })

  it('切換範圍後，取代的固定結果解除，排除清單也重設', async () => {
    const { wb, view } = setup([
      makeCookie({ name: 'session_id', value: 'a' }),
      makeCookie({ name: 'session_admin', domain: 'admin.example.com', value: 'b' }),
      makeCookie({ name: 'other', value: 'session' }),
    ])
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session', includeValue: true })
    wb.setReplaceValue('X')
    wb.setReplaceExcluded(view('session_id').identity, true)
    await wb.replaceAll()
    expect(view('other').replaced).toBe(true)

    await wb.setScope('site')

    // 固定結果解除：已被取代成 X 的 other 不再符合搜尋條件
    expect(names(ready(wb.getState()))).toEqual(['session_admin', 'session_id'])
    expect(view('session_id').replace).toMatchObject({ included: true })
  })

  it('切換範圍時，未儲存修改保留', async () => {
    const { wb, view } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    await wb.edit(view('own').identity, { value: 'edited' })

    await wb.setScope('site')
    await wb.setScope('page')

    expect(view('own')).toMatchObject({ hasPendingEdit: true, withPendingEdit: { value: 'edited' } })
  })

  it('切換範圍後復原，清單仍是目前範圍的 cookie', async () => {
    const { wb, view } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    await wb.setScope('site')
    await wb.remove(view('sibling').identity)

    await wb.undo()

    expect(names(ready(wb.getState()))).toEqual(['deep', 'own', 'parent', 'sibling'])
  })

  it('讀取失敗時顯示錯誤', async () => {
    const { wb, store } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    store.failNextGetAll = new Error('boom')

    await wb.setScope('site')

    expect(wb.getState()).toEqual({ status: 'error', message: 'boom' })
  })

  it('較早的範圍讀取失敗時，不影響較新的切換結果', async () => {
    const { wb, store } = setup(SITE_COOKIES)
    await wb.load({ url: PAGE })
    store.failNextGetAll = new Error('stale')

    const first = wb.setScope('site')
    const second = wb.setScope('page')
    await Promise.all([first, second])

    const state = ready(wb.getState())
    expect(state.scope).toBe('page')
    expect(names(state)).toEqual(['own', 'parent'])
  })
})
