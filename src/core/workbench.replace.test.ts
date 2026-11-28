import { describe, expect, it } from 'vitest'
import { FakeSettingsStorage, makeCookie } from './testing/fakes'
import { NEW_COOKIE_ID } from './workbench'
import { PAGE, ready, setup } from './testing/harness'

const cookies = () => [
  makeCookie({ name: 'session_id', value: 'a1' }),
  makeCookie({ name: 'session_token', value: 'b2' }),
  makeCookie({ name: 'widget_state', value: 'collapsed' }),
  makeCookie({ name: 'theme', value: 'dark' }),
]

describe('Cookie 工作台：搜尋取代', () => {
  it('設定取代值後，符合搜尋條件的 cookie 成為取代目標', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })

    wb.setReplaceValue('X')

    expect(view('session_id').replace).toEqual({ included: true, willChange: true, newValue: 'X' })
    expect(ready(wb.getState()).replace).toEqual({
      available: true,
      value: 'X',
      targets: ['session_id', 'session_token'],
      inProgress: false,
      canReplace: true,
    })
  })

  it('搜尋 se、排除一筆、取代：只有勾選的 cookie 的 value 被整個取代', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'se' })
    wb.setReplaceValue('NEW')
    wb.setReplaceExcluded(view('session_token').identity, true)

    await wb.replaceAll()

    const values = Object.fromEntries(store.cookies.map((c) => [c.name, c.value]))
    expect(values).toEqual({ session_id: 'NEW', session_token: 'b2', widget_state: 'collapsed', theme: 'dark' })
    expect(ready(wb.getState()).notice).toMatchObject({ kind: 'replaced', replaced: 1, failed: 0, undoable: true })
    expect(ready(wb.getState()).undo).toEqual({ kind: 'replace', count: 1 })
  })

  it('開啟 value 比對後取代：因為 value 符合而出現的 cookie，取代後仍留在清單上並標上「已取代」', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'se', includeValue: true })
    wb.setReplaceValue('X')

    await wb.replaceAll()

    const state = ready(wb.getState())
    expect(state.cookies.map((v) => v.cookie.name)).toEqual(['session_id', 'session_token', 'widget_state'])
    expect(view('widget_state')).toMatchObject({ replaced: true, cookie: { value: 'X' } })
  })

  it('搜尋條件改變後，固定結果解除，排除清單也重設', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'se', includeValue: true })
    wb.setReplaceValue('X')
    wb.setReplaceExcluded(view('session_id').identity, true)
    await wb.replaceAll()

    wb.setSearch({ includeValue: false })

    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toEqual(['session_id', 'session_token'])
    expect(view('session_id')).toMatchObject({ replaced: false, replace: { included: true } })
  })

  it('取代值是空字串時，沒有取代目標', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })

    wb.setReplaceValue('')
    await wb.replaceAll()

    expect(ready(wb.getState()).replace.targets).toEqual([])
    expect(view('session_id').replace).toBeNull()
    expect(store.find('session_id')?.value).toBe('a1')
  })

  it('value 本來就等於取代值的 cookie 不是目標', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })

    wb.setReplaceValue('a1')

    expect(ready(wb.getState()).replace.targets).toEqual(['session_token'])
    expect(view('session_id').replace).toEqual({ included: true, willChange: false, newValue: 'a1' })
  })

  it('regex 寫錯時不能取代（清單不篩選，避免取代全部）', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: '(', regex: true })

    wb.setReplaceValue('X')

    expect(ready(wb.getState()).replace).toMatchObject({ available: false, targets: [] })
  })

  it('還沒儲存的新 cookie 不是取代目標', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'session_new' })
    wb.setSearch({ query: 'session' })

    wb.setReplaceValue('X')

    expect(ready(wb.getState()).replace.targets).toEqual(['session_id', 'session_token'])
  })

  it('有未儲存修改的 cookie 被取代時，value 的修改被蓋過，其他欄位的修改保留', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.edit(view('session_id').identity, { value: 'typed', httpOnly: true })
    wb.setSearch({ query: 'session_id' })
    wb.setReplaceValue('X')

    await wb.replaceAll()

    expect(store.find('session_id')).toMatchObject({ value: 'X', httpOnly: false })
    expect(view('session_id').withPendingEdit).toMatchObject({ value: 'X', httpOnly: true })
    expect(view('session_id').hasPendingEdit).toBe(true)
  })

  it('復原後，value 全部改回原值', async () => {
    const { wb, store } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })
    wb.setReplaceValue('X')
    await wb.replaceAll()

    await wb.undo()

    const values = Object.fromEntries(store.cookies.map((c) => [c.name, c.value]))
    expect(values).toMatchObject({ session_id: 'a1', session_token: 'b2' })
  })

  it('部分寫入失敗時，回報的數量正確，失敗的那筆標示原因，復原只還原成功的', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })
    wb.setReplaceValue('X')
    store.rejectNextSet = 'nope'

    await wb.replaceAll()

    expect(ready(wb.getState()).notice).toMatchObject({ kind: 'replaced', replaced: 1, failed: 1 })
    expect(ready(wb.getState()).undo).toEqual({ kind: 'replace', count: 1 })
    const failedName = store.cookies.find((c) => c.name.startsWith('session') && c.value !== 'X')!.name
    expect(view(failedName).error).toEqual({ kind: 'rejected', reason: 'nope' })
  })

  it('搜尋條件與固定結果存在 session 區，重新開啟 popup 時仍在', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup(cookies(), storage)
    await first.wb.load({ url: PAGE })
    first.wb.setSearch({ query: 'se', includeValue: true })
    first.wb.setReplaceValue('X')
    await first.wb.replaceAll()

    const reopened = setup(first.store.cookies, storage)
    await reopened.wb.load({ url: PAGE })

    expect(ready(reopened.wb.getState()).search).toMatchObject({ query: 'se', includeValue: true })
    expect(reopened.view('widget_state').replaced).toBe(true)
  })

  it('換到別的網站時，不沿用上一個網站的搜尋條件', async () => {
    const storage = new FakeSettingsStorage()
    const first = setup(cookies(), storage)
    await first.wb.load({ url: PAGE })
    first.wb.setSearch({ query: 'se' })

    const elsewhere = setup([], storage)
    await elsewhere.wb.load({ url: 'https://other.example.org/' })

    expect(ready(elsewhere.wb.getState()).search.query).toBe('')
  })

  it('取代值中的換行會被移除', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })

    wb.setReplaceValue('a\nb')

    expect(ready(wb.getState()).replace.value).toBe('ab')
  })

  it('復原取代後，解除固定結果與「已取代」標記，其他欄位的未儲存修改保留', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    await wb.edit(view('session_id').identity, { httpOnly: true })
    wb.setSearch({ query: 'se', includeValue: true })
    wb.setReplaceValue('X')
    await wb.replaceAll()

    await wb.undo()

    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toEqual(['session_id', 'session_token', 'widget_state'])
    expect(view('widget_state').replaced).toBe(false)
    expect(view('session_id').withPendingEdit).toMatchObject({ value: 'a1', httpOnly: true })
  })

  it('全部寫入失敗時，不建立固定結果', async () => {
    const { wb, store, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session_id' })
    wb.setReplaceValue('X')
    store.rejectNextSet = 'nope'

    await wb.replaceAll()

    expect(view('session_id').replaced).toBe(false)
    expect(ready(wb.getState()).notice).toMatchObject({ kind: 'replaced', replaced: 0, failed: 1, undoable: false })
  })

  it('取代寫入期間改了搜尋條件，不會用新條件固定舊的結果', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })
    wb.setReplaceValue('X')

    const replacing = wb.replaceAll()
    wb.setSearch({ query: 'theme' })
    await replacing

    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toEqual(['theme'])
  })

  it('固定結果期間新增並儲存的 cookie，仍會顯示在清單上', async () => {
    const { wb } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session' })
    wb.setReplaceValue('X')
    await wb.replaceAll()

    await wb.addCookie()
    await wb.edit(NEW_COOKIE_ID, { name: 'extra' })
    await wb.save(NEW_COOKIE_ID)

    expect(ready(wb.getState()).cookies.map((v) => v.cookie.name)).toContain('extra')
  })

  it('取代預覽帶有新值；按鈕是否可用由核心決定', async () => {
    const { wb, view } = setup(cookies())
    await wb.load({ url: PAGE })
    wb.setSearch({ query: 'session_id' })
    expect(ready(wb.getState()).replace.canReplace).toBe(false)

    wb.setReplaceValue('X')

    expect(view('session_id').replace).toEqual({ included: true, willChange: true, newValue: 'X' })
    expect(ready(wb.getState()).replace.canReplace).toBe(true)
  })
})
