import { describe, expect, it } from 'vitest'
import { FakeSettingsStorage, makeCookie } from './testing/fakes'
import { PAGE, ready, setup } from './testing/harness'

describe('Cookie 工作台：刪除與復原', () => {
  it('刪除後，cookie 從瀏覽器與清單上消失，並通知可以復原', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' }), makeCookie({ name: 'lang' })])
    await wb.load({ url: PAGE })

    await wb.remove(view('theme').identity)

    expect(store.find('theme')).toBeUndefined()
    const state = ready(wb.getState())
    expect(state.cookies.map((v) => v.cookie.name)).toEqual(['lang'])
    expect(state.notice).toMatchObject({ kind: 'deleted', name: 'theme' })
    expect(state.undo).toEqual({ kind: 'delete', name: 'theme' })
  })

  it('刪除後復原，cookie 回到瀏覽器與清單上，並通知已復原', async () => {
    const original = makeCookie({ name: 'theme', value: 'dark', httpOnly: true })
    const { wb, store, view } = setup([original])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)

    await wb.undo()

    expect(store.cookies).toEqual([original])
    expect(view('theme').cookie).toEqual(original)
    expect(ready(wb.getState()).notice).toMatchObject({ kind: 'undone', label: { kind: 'delete', name: 'theme' } })
  })

  it('編輯後復原，cookie 回到原值', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'dark', secure: true })
    await wb.save(view('theme').identity)
    expect(ready(wb.getState()).undo).toEqual({ kind: 'edit', name: 'theme' })

    await wb.undo()

    expect(store.cookies).toEqual([makeCookie({ name: 'theme', value: 'light' })])
    expect(view('theme').cookie.value).toBe('light')
  })

  it('改了 Cookie 身分再復原，只剩原本的 cookie', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { name: 'color_theme', path: '/app' })
    await wb.save(view('theme').identity)

    await wb.undo()

    expect(store.cookies).toEqual([makeCookie({ name: 'theme', value: 'dark' })])
    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toEqual(['theme'])
  })

  it('改名覆蓋了既有 cookie 再復原，兩個原本的 cookie 都回來', async () => {
    const theme = makeCookie({ name: 'theme', value: 'dark' })
    const existing = makeCookie({ name: 'color_theme', value: 'old' })
    const { wb, store, view } = setup([theme, existing])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { name: 'color_theme' })
    await wb.save(view('theme').identity)

    await wb.undo()

    expect(store.cookies).toHaveLength(2)
    expect(store.cookies).toEqual(expect.arrayContaining([theme, existing]))
  })

  it('執行第二個會寫入的操作後，第一個操作就不能復原', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' }), makeCookie({ name: 'lang' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)
    await wb.remove(view('lang').identity)

    await wb.undo()

    expect(store.cookies.map((c) => c.name)).toEqual(['lang'])
  })

  it('復原本身不能再被復原', async () => {
    const { wb, view } = setup([makeCookie({ name: 'theme' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)

    await wb.undo()

    expect(ready(wb.getState()).undo).toBeNull()
  })

  it('重新建立工作台（重新開啟 popup）後，仍然可以復原上一個操作', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup([makeCookie({ name: 'theme', value: 'dark' })], storage)
    await first.wb.load({ url: PAGE })
    await first.wb.remove(first.view('theme').identity)

    const reopened = setup(first.store.cookies, storage)
    await reopened.wb.load({ url: PAGE })
    expect(ready(reopened.wb.getState()).undo).toEqual({ kind: 'delete', name: 'theme' })
    await reopened.wb.undo()

    expect(reopened.store.cookies).toEqual([makeCookie({ name: 'theme', value: 'dark' })])
    expect(reopened.view('theme').cookie.value).toBe('dark')
  })

  it('刪除失敗時，cookie 留在清單上並回報原因，也不會產生復原', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' })])
    await wb.load({ url: PAGE })
    store.rejectNextRemove = 'nope'

    await wb.remove(view('theme').identity)

    expect(view('theme').error).toEqual({ kind: 'deleteRejected', reason: 'nope' })
    expect(ready(wb.getState()).undo).toBeNull()
  })

  it('復原時部分寫入失敗，通知復原失敗', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)
    store.rejectNextSet = 'nope'

    await wb.undo()

    expect(ready(wb.getState()).notice).toMatchObject({ kind: 'undoFailed', label: { kind: 'delete', name: 'theme' } })
  })
})
