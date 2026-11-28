import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { NEW_COOKIE_ID } from './workbench'
import { PAGE, ready, setup } from './testing/harness'

const cookies = () => [
  makeCookie({ name: 'session_id' }),
  makeCookie({ name: 'session_token' }),
  makeCookie({ name: 'theme' }),
]

describe('Cookie 工作台：刪除全部', () => {
  it('沒有搜尋條件時，刪除整個範圍，並通知可以復原', async () => {
    const { wb, store } = setup(cookies())
    await wb.load({ url: PAGE })

    await wb.removeAll()

    expect(store.cookies).toEqual([])
    const state = ready(wb.getState())
    expect(state.cookies).toEqual([])
    expect(state.notice).toMatchObject({ kind: 'deletedAll', deleted: 3, failed: 0, undoable: true })
    expect(state.undo).toEqual({ kind: 'deleteAll', count: 3 })
  })

  it('有搜尋條件時，只刪除符合的 cookie', async () => {
    const { wb, store } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })

    await wb.removeAll()

    expect(store.cookies.map((c) => c.name)).toEqual(['theme'])
    expect(ready(wb.getState()).undo).toEqual({ kind: 'deleteAll', count: 2 })
  })

  it('復原後全部恢復', async () => {
    const original = cookies()
    const { wb, store } = setup(original.map((c) => ({ ...c })))
    await wb.load({ url: PAGE })
    await wb.removeAll()

    await wb.undo()

    expect(store.cookies).toEqual(expect.arrayContaining(original))
    expect(store.cookies).toHaveLength(3)
    expect(ready(wb.getState()).cookies).toHaveLength(3)
  })

  it('部分刪除失敗時，回報成功與失敗的數量；失敗的那筆留在清單上並顯示原因，復原只還原刪掉的', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    store.rejectNextRemove = 'locked'

    await wb.removeAll()

    const state = ready(wb.getState())
    expect(state.notice).toMatchObject({ kind: 'deletedAll', deleted: 2, failed: 1 })
    expect(state.undo).toEqual({ kind: 'deleteAll', count: 2 })
    expect(store.cookies).toHaveLength(1)
    const survivor = store.cookies[0]!.name
    expect(view(survivor).error).toEqual({ kind: 'deleteRejected', reason: 'locked' })

    await wb.undo()
    expect(store.cookies).toHaveLength(3)
  })

  it('全部刪除失敗時，保留原本的復原', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'a' }), makeCookie({ name: 'b' })])
    await wb.load({ url: PAGE })
    await wb.remove(view('a').identity)
    store.rejectNextRemove = 'locked'

    await wb.removeAll()

    const state = ready(wb.getState())
    expect(state.notice).toMatchObject({ kind: 'deletedAll', deleted: 0, failed: 1, undoable: false })
    expect(state.undo).toEqual({ kind: 'delete', name: 'a' })
  })

  it('還沒儲存的新 cookie 不會被刪除全部影響', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.addCookie()

    await wb.removeAll()

    expect(ready(wb.getState()).cookies.map((v) => v.identity)).toEqual([NEW_COOKIE_ID])
  })

  it('沒有可以刪除的 cookie 時，不做任何事', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'nothing' })

    await wb.removeAll()

    expect(ready(wb.getState())).toMatchObject({ notice: null, undo: null })
  })

  it('有搜尋條件時刪除再復原，只恢復符合的那幾筆，其他不受影響', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })
    await wb.removeAll()
    wb.setSearch({ query: '' })
    await wb.edit(view('theme').identity, { value: 'changed' })
    await wb.save(view('theme').identity)
    await wb.edit(view('theme').identity, { value: 'unsaved' })

    // 上一個操作是編輯 theme，復原它；再確認 session_* 沒有被復原
    await wb.undo()
    expect(store.cookies.map((c) => c.name)).toEqual(['theme'])
  })

  it('對外提供刪除全部的摘要：筆數、其中有未儲存修改的筆數、範圍與搜尋字串', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.edit(view('session_id').identity, { value: 'unsaved' })
    await wb.addCookie()

    expect(ready(wb.getState()).deleteAll).toEqual({
      count: 3,
      withPendingEdits: 1,
      filtering: false,
      query: '',
      scope: 'page',
      inProgress: false,
    })

    wb.setSearch({ query: 'theme' })
    expect(ready(wb.getState()).deleteAll).toMatchObject({ count: 1, withPendingEdits: 0, filtering: true, query: 'theme' })
  })
})
