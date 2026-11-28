import { describe, expect, it } from 'vitest'
import { FakeSettingsStorage, makeCookie } from './testing/fakes'
import { NEW_COOKIE_ID } from './workbench'
import { PAGE, ready, setup } from './testing/harness'

describe('Cookie 工作台：新增 cookie', () => {
  it.each([
    ['https 頁面', PAGE, true],
    ['http 頁面', 'http://app.example.com/dashboard', false],
  ])('%s：清單頂部出現一筆套用預設值的新 cookie', async (_label, url, secure) => {
    const { wb } = setup([makeCookie({ name: 'a' })])
    await wb.load({ url, storeId: '1' })

    await wb.addCookie()

    const [first] = ready(wb.getState()).cookies
    expect(first?.isNew).toBe(true)
    expect(first?.hasPendingEdit).toBe(true)
    expect(first?.withPendingEdit).toEqual({
      name: '',
      value: '',
      domain: 'app.example.com',
      hostOnly: true,
      path: '/',
      expires: null,
      secure,
      sameSite: 'Lax',
      httpOnly: false,
      partitioned: false,
      storeId: '1',
    })
  })

  it('同一時間最多只有一筆未儲存的新 cookie', async () => {
    const { wb } = setup([])
    await wb.load({ url: PAGE })

    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'first' })
    await wb.addCookie()

    const views = ready(wb.getState()).cookies
    expect(views.filter((v) => v.isNew)).toHaveLength(1)
    expect(views[0]?.withPendingEdit.name).toBe('first')
  })

  it('儲存後瀏覽器裡有這筆 cookie，清單上變成一般的 cookie，並可以復原', async () => {
    const { wb, store, view } = setup([])
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'theme', value: 'dark' })

    await wb.save(NEW_COOKIE_ID)

    expect(store.cookies).toEqual([makeCookie({ name: 'theme', value: 'dark', secure: true })])
    expect(view('theme').isNew).toBe(false)
    expect(view('theme').hasPendingEdit).toBe(false)
    const state = ready(wb.getState())
    expect(state.cookies.filter((v) => v.isNew)).toHaveLength(0)
    expect(state.notice).toMatchObject({ kind: 'added', name: 'theme', undoable: true })
    expect(state.undo).toEqual({ kind: 'add', name: 'theme' })
  })

  it('復原新增，這筆 cookie 從瀏覽器刪除', async () => {
    const { wb, store } = setup([])
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'theme', value: 'dark' })
    await wb.save(NEW_COOKIE_ID)

    await wb.undo()

    expect(store.cookies).toEqual([])
    expect(ready(wb.getState()).cookies).toEqual([])
  })

  it('新 cookie 和既有 cookie 同名時提示會覆蓋；儲存後復原，既有的 cookie 回來', async () => {
    const existing = makeCookie({ name: 'theme', value: 'old', secure: true })
    const { wb, store } = setup([existing])
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'theme', value: 'new' })
    expect(ready(wb.getState()).cookies[0]?.overwritesExisting).toBe(true)

    await wb.save(NEW_COOKIE_ID)
    expect(store.cookies).toEqual([{ ...existing, value: 'new' }])
    await wb.undo()

    expect(store.cookies).toEqual([existing])
  })

  it('還沒儲存的新 cookie 按捨棄會直接移除，原本的復原不受影響', async () => {
    const { wb, view } = setup([makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('a').identity)
    await wb.addCookie()

    await wb.discard(NEW_COOKIE_ID)

    const state = ready(wb.getState())
    expect(state.cookies).toEqual([])
    expect(state.undo).toEqual({ kind: 'delete', name: 'a' })
  })

  it('name 是空的就儲存，回報 name 不可為空，不寫入', async () => {
    const { wb, store } = setup([])
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { value: 'x' })

    await wb.save(NEW_COOKIE_ID)

    expect(store.cookies).toEqual([])
    expect(ready(wb.getState()).cookies[0]?.error).toEqual({ kind: 'validation', rule: 'emptyName' })
  })

  it('重新開啟 popup 時，還沒儲存的新 cookie 仍在', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup([], storage)
    await first.wb.load({ url: PAGE })
    await first.wb.addCookie()
    await first.wb.edit(NEW_COOKIE_ID, { name: 'unsaved', value: 'x' })

    const reopened = setup([], storage)
    await reopened.wb.load({ url: PAGE })

    const [restored] = ready(reopened.wb.getState()).cookies
    expect(restored?.isNew).toBe(true)
    expect(restored?.withPendingEdit).toMatchObject({ name: 'unsaved', value: 'x' })
  })

  it('換到別的網站時，不顯示上一個網站還沒儲存的新 cookie', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup([], storage)
    await first.wb.load({ url: PAGE })
    await first.wb.addCookie()

    const elsewhere = setup([], storage)
    await elsewhere.wb.load({ url: 'https://other.example.org/' })

    expect(ready(elsewhere.wb.getState()).cookies).toEqual([])
  })

  it('儲存新 cookie 的寫入期間繼續編輯，新的修改會保留成這筆 cookie 的未儲存修改', async () => {
    const { wb, store, view } = setup([])
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'theme', value: 'dark' })

    const saving = wb.save(NEW_COOKIE_ID)
    await wb.edit(NEW_COOKIE_ID, { value: 'dim' })
    await saving

    expect(store.find('theme')?.value).toBe('dark')
    expect(view('theme').hasPendingEdit).toBe(true)
    expect(view('theme').withPendingEdit.value).toBe('dim')
  })

  it('標題列的筆數不計入未儲存的新 cookie', async () => {
    const { wb } = setup([makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })

    await wb.addCookie()

    expect(ready(wb.getState()).savedCount).toBe(1)
  })
})
