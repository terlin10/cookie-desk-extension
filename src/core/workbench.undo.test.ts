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

    expect(ready(wb.getState()).notice).toMatchObject({
      kind: 'undoFailed',
      label: { kind: 'delete', name: 'theme' },
      failed: 1,
      total: 1,
    })
  })

  it('寫入失敗的操作不會取代原本的復原', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' }), makeCookie({ name: 'lang', value: 'en' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)
    await wb.edit(view('lang').identity, { value: 'fr' })
    store.rejectNextSet = 'nope'

    await wb.save(view('lang').identity)

    expect(ready(wb.getState()).undo).toEqual({ kind: 'delete', name: 'theme' })
  })

  it('只有作用的通知可以復原，snackbar 沒顯示時才出現復原橫幅', async () => {
    const { wb, view } = setup([makeCookie({ name: 'theme' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)
    const state = ready(wb.getState())
    expect(state.notice).toMatchObject({ undoable: true })
    expect(state.showUndoBanner).toBe(false)

    wb.dismissNotice(state.notice!.id)
    expect(ready(wb.getState()).showUndoBanner).toBe(true)

    await wb.undo()
    expect(ready(wb.getState()).notice).toMatchObject({ undoable: false })
  })

  it('復原資訊只在同一個網站出現', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup([makeCookie({ name: 'theme' })], storage)
    await first.wb.load({ url: PAGE })
    await first.wb.remove(first.view('theme').identity)

    const elsewhere = setup([makeCookie({ name: 'x', domain: 'other.example.org' })], storage)
    await elsewhere.wb.load({ url: 'https://other.example.org/' })
    expect(ready(elsewhere.wb.getState()).undo).toBeNull()

    const back = setup([], storage)
    await back.wb.load({ url: PAGE })
    expect(ready(back.wb.getState()).undo).toEqual({ kind: 'delete', name: 'theme' })
  })

  it('儲存寫入期間按下刪除，不會干擾這次儲存', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    const id = view('theme').identity
    await wb.edit(id, { value: 'dark' })

    await Promise.all([wb.save(id), wb.remove(id)])

    expect(store.find('theme')?.value).toBe('dark')
  })

  it('復原改了 Cookie 身分的編輯後，不會殘留未儲存修改', async () => {
    const storage = new FakeSettingsStorage()
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'dark' })], storage)
    await wb.load({ url: PAGE })
    const id = view('theme').identity
    await wb.edit(id, { name: 'color_theme' })
    const saving = wb.save(id)
    await wb.edit(id, { value: 'dim' })
    await saving

    await wb.undo()

    const reopened = setup(store.cookies, storage)
    await reopened.wb.load({ url: PAGE })
    expect(Object.keys((await storage.session.get<Record<string, unknown>>('pendingEdits')) ?? {})).toEqual([])
    expect(reopened.view('theme').hasPendingEdit).toBe(false)
  })

  it('復原後無法重新讀取清單時，顯示讀取錯誤', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('theme').identity)
    store.failNextGetAll = new Error('boom')

    await wb.undo()

    expect(wb.getState()).toEqual({ status: 'error', message: 'boom' })
  })
})
