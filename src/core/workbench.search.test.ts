import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { NEW_COOKIE_ID } from './workbench'
import { PAGE, ready, setup } from './testing/harness'

const names = (wb: ReturnType<typeof setup>['wb']) => ready(wb.getState()).cookies.map((v) => v.cookie.name)

describe('Cookie 工作台：搜尋', () => {
  const cookies = () => [
    makeCookie({ name: 'session_id', value: 'abc' }),
    makeCookie({ name: 'widget_state', value: 'collapsed' }),
    makeCookie({ name: 'api_base', value: 'https://staging.example.com', domain: '.example.com', hostOnly: false }),
    makeCookie({ name: 'Theme', value: 'dark' }),
  ]

  it('預設只比對 name', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'se' })

    expect(names(wb)).toEqual(['api_base', 'session_id'])
  })

  it('開啟 value 比對後，value 符合的 cookie 也會出現，並標出符合的片段', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'se', includeValue: true })

    expect(names(wb)).toEqual(['api_base', 'session_id', 'widget_state'])
    expect(view('widget_state').valueMatches).toEqual([{ start: 6, end: 8 }])
    expect(view('session_id').valueMatches).toEqual([])
  })

  it('沒有比對 value 時，不標出 value 的片段', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'a' })

    expect(view('api_base').valueMatches).toEqual([])
  })

  it('開啟 domain 比對後，domain 符合的 cookie 也會出現', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'app.example' })
    expect(names(wb)).toEqual([])

    wb.setSearch({ includeDomain: true })
    expect(names(wb)).toEqual(['session_id', 'Theme', 'widget_state'])
  })

  it('預設不分大小寫；開啟大小寫敏感後要完全符合', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'theme' })
    expect(names(wb)).toEqual(['Theme'])

    wb.setSearch({ caseSensitive: true })
    expect(names(wb)).toEqual([])
  })

  it('regex 模式用模式比對；未開啟時，特殊字元視為一般文字', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: '^(api|session)' })
    expect(names(wb)).toEqual([])

    wb.setSearch({ regex: true })
    expect(names(wb)).toEqual(['api_base', 'session_id'])
  })

  it('regex 寫錯時回報錯誤，清單維持不篩選', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: '(', regex: true })

    const state = ready(wb.getState())
    expect(state.searchError).not.toBeNull()
    expect(state.cookies).toHaveLength(4)
  })

  it('回報符合的筆數與範圍內的總筆數', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })

    wb.setSearch({ query: 'se' })

    expect(ready(wb.getState())).toMatchObject({ matchedCount: 2, savedCount: 4 })
  })

  it('以畫面上的值（含未儲存修改）比對', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.edit(view('Theme').identity, { value: 'light-mode' })

    wb.setSearch({ query: 'light', includeValue: true })

    expect(names(wb)).toEqual(['Theme'])
  })

  it('還沒儲存的新 cookie 不受搜尋影響，一律顯示', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.addCookie()

    wb.setSearch({ query: 'nothing-matches' })

    const state = ready(wb.getState())
    expect(state.cookies.map((v) => v.identity)).toEqual([NEW_COOKIE_ID])
    expect(state.matchedCount).toBe(0)
  })

  it('清空搜尋字串後，顯示全部', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'se' })

    wb.setSearch({ query: '' })

    expect(names(wb)).toHaveLength(4)
  })

  it('有未儲存修改的 cookie，改到不再符合時仍留在清單上', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'dark', includeValue: true })

    await wb.edit(view('Theme').identity, { value: 'light' })

    expect(names(wb)).toEqual(['Theme'])
  })

  it('對外告知是否正在篩選（有搜尋字串且 regex 有效）', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    expect(ready(wb.getState()).filtering).toBe(false)

    wb.setSearch({ query: 'se' })
    expect(ready(wb.getState()).filtering).toBe(true)

    wb.setSearch({ query: '(', regex: true })
    expect(ready(wb.getState()).filtering).toBe(false)
  })

  it('以字元為單位標出符合片段（不會切壞 emoji）', async () => {
    const { wb, view } = setup([makeCookie({ name: 'mood', value: '😀ok' })])
    await wb.load({ url: PAGE })

    wb.setSearch({ query: '.', regex: true, includeValue: true })

    expect(view('mood').valueMatches[0]).toEqual({ start: 0, end: 2 })
  })
})
