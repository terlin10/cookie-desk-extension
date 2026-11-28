import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { NOW, PAGE, setup } from './testing/harness'

describe('Cookie 工作台：屬性編輯與 Cookie 身分變更', () => {
  it('改 name 後儲存：新 cookie 存在、舊 cookie 不存在，清單顯示新 name', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { name: 'color_theme' })
    await wb.save(view('theme').identity)

    expect(store.find('theme')).toBeUndefined()
    expect(store.find('color_theme')).toMatchObject({ value: 'dark' })
    expect(view('color_theme').hasPendingEdit).toBe(false)
  })

  it('新 cookie 寫入失敗時，舊 cookie 不動，未儲存修改保留並回報原因', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { name: 'color_theme' })
    store.rejectNextSet = 'invalid name'

    await wb.save(view('theme').identity)

    expect(store.cookies.map((c) => c.name)).toEqual(['theme'])
    expect(view('theme').hasPendingEdit).toBe(true)
    expect(view('theme').error).toEqual({ kind: 'rejected', reason: 'invalid name' })
  })

  it('舊 cookie 刪除失敗時，兩個 cookie 都留在清單上，並在舊的那筆回報原因', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { name: 'color_theme' })
    store.rejectNextRemove = 'remove failed'

    await wb.save(view('theme').identity)

    expect(store.cookies.map((c) => c.name).sort()).toEqual(['color_theme', 'theme'])
    expect(view('theme').error).toEqual({ kind: 'rejected', reason: 'remove failed' })
    expect(view('theme').hasPendingEdit).toBe(false)
    expect(view('color_theme').error).toBeNull()
  })

  it('修改屬性後儲存，覆蓋同一個 cookie，不會多出新的', async () => {
    const expires = Date.UTC(2027, 0, 1)
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { secure: true, httpOnly: true, sameSite: 'Strict', expires })
    await wb.save(view('theme').identity)

    expect(store.findAll('theme')).toEqual([
      makeCookie({ name: 'theme', value: 'dark', secure: true, httpOnly: true, sameSite: 'Strict', expires }),
    ])
  })

  it('取消 HostOnly 會改變 Cookie 身分：只留下帶前導點 domain 的新 cookie', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark', hostOnly: true })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { hostOnly: false })
    await wb.save(view('theme').identity)

    expect(store.findAll('theme')).toEqual([
      makeCookie({ name: 'theme', value: 'dark', hostOnly: false, domain: '.app.example.com' }),
    ])
  })

  it.each([
    ['name', { name: 'color_theme' }, true],
    ['domain', { domain: 'example.com', hostOnly: false }, true],
    ['path', { path: '/admin' }, true],
    ['HostOnly', { hostOnly: false }, true],
    ['value', { value: 'light' }, false],
    ['Secure', { secure: true }, false],
  ] as const)('修改 %s 時，是否提示「將以新 cookie 取代」', async (_label, patch, replaces) => {
    const { wb, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, patch)

    expect(view('theme').replacesCookie).toBe(replaces)
  })

  it('只改其他欄位時，SameSite 未指定（unspecified）不會被改成 Lax', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark', sameSite: 'Unspecified' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { value: 'light', httpOnly: true })
    await wb.save(view('theme').identity)

    expect(store.find('theme')?.sameSite).toBe('Unspecified')
  })

  it.each([
    ['把 name 改成空白', { name: 'theme' }, { name: '  ' }, 'emptyName'],
    ['__Host- 前綴把 Path 改成 / 以外', { name: '__Host-csrf', secure: true }, { path: '/admin' }, 'hostPrefix'],
  ] as const)('驗證不通過（%s）時不寫入', async (_label, cookie, patch, rule) => {
    const { wb, store, view } = setup([makeCookie(cookie)])
    await wb.load({ url: PAGE })

    await wb.edit(view(cookie.name).identity, patch)
    await wb.save(view(cookie.name).identity)

    expect(store.cookies).toEqual([makeCookie(cookie)])
    expect(view(cookie.name).error).toEqual({ kind: 'validation', rule })
  })

  it('改名成已存在的 cookie 時，覆蓋那一筆，清單不會出現重複', async () => {
    const { wb, store, view } = setup([
      makeCookie({ name: 'theme', value: 'dark' }),
      makeCookie({ name: 'color_theme', value: 'old' }),
    ])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { name: 'color_theme' })
    await wb.save(view('theme').identity)

    expect(store.cookies).toEqual([makeCookie({ name: 'color_theme', value: 'dark' })])
    const state = wb.getState()
    expect(state.status === 'ready' && state.cookies.map((v) => v.cookie.name)).toEqual(['color_theme'])
    expect(view('color_theme').withPendingEdit.value).toBe('dark')
  })

  it('改名成已存在的 cookie 時，在儲存前提示會覆蓋那一筆', async () => {
    const { wb, view } = setup([makeCookie({ name: 'theme' }), makeCookie({ name: 'color_theme' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('theme').identity, { name: 'color_theme' })

    expect(view('theme').overwritesExisting).toBe(true)
    await wb.edit(view('theme').identity, { name: 'other' })
    expect(view('theme').overwritesExisting).toBe(false)
  })

  it('取消 Session 時，到期時間預設為 30 天後；再勾回 Session 則沒有到期時間', async () => {
    const { wb, view } = setup([makeCookie({ name: 'theme', expires: null })])
    await wb.load({ url: PAGE })

    await wb.setSessionCookie(view('theme').identity, false)
    expect(view('theme').withPendingEdit.expires).toBe(NOW + 30 * 24 * 60 * 60 * 1000)

    await wb.setSessionCookie(view('theme').identity, true)
    expect(view('theme').withPendingEdit.expires).toBeNull()
    expect(view('theme').hasPendingEdit).toBe(false)
  })
})
