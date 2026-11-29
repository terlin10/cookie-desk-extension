import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { PAGE, ready, setup } from './testing/harness'

const listOf = (wb: ReturnType<typeof setup>['wb']) => ready(wb.getState()).cookies.map((v) => v.cookie.name)
/** 等擴充功能自己寫入造成的、較晚送達的變更事件 */
const flushEvents = () => new Promise((r) => setTimeout(r, 0))

describe('Cookie 工作台：網站同步', () => {
  it('網站更新了沒有未儲存修改的 cookie：直接顯示新值', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })

    store.siteSet(makeCookie({ name: 'theme', value: 'dark' }))

    expect(view('theme')).toMatchObject({ cookie: { value: 'dark' }, hasPendingEdit: false, siteChange: null })
  })

  it('網站新增範圍內的 cookie 會出現在清單上，範圍外的不會', async () => {
    const { wb, store } = setup([makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })

    store.siteSet(makeCookie({ name: 'added' }))
    store.siteSet(makeCookie({ name: 'other-site', domain: 'example.org' }))
    store.siteSet(makeCookie({ name: 'other-path', path: '/admin' }))

    expect(listOf(wb)).toEqual(['a', 'added'])
    expect(ready(wb.getState()).savedCount).toBe(2)
  })

  it('網站刪除 cookie 後，清單移除那一筆', async () => {
    const theme = makeCookie({ name: 'theme' })
    const { wb, store } = setup([theme, makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })

    store.siteRemove(theme)

    expect(listOf(wb)).toEqual(['a'])
  })

  it('整個網站範圍會接收子網域的變更', async () => {
    const { wb, store } = setup([makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })
    await wb.setScope('site')

    store.siteSet(makeCookie({ name: 'admin', domain: 'admin.example.com' }))

    expect(listOf(wb)).toEqual(['a', 'admin'])
  })

  it('網站更新了有未儲存修改的 cookie：修改內容保留，並帶有標記', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'mine' })

    store.siteSet(makeCookie({ name: 'theme', value: 'dark' }))

    expect(view('theme')).toMatchObject({
      cookie: { value: 'dark' },
      withPendingEdit: { value: 'mine' },
      hasPendingEdit: true,
      siteChange: 'updated',
    })
  })

  it('載入最新值（捨棄）後，標記和修改內容都清除', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'mine' })
    store.siteSet(makeCookie({ name: 'theme', value: 'dark' }))

    await wb.discard(view('theme').identity)

    expect(view('theme')).toMatchObject({ withPendingEdit: { value: 'dark' }, hasPendingEdit: false, siteChange: null })
  })

  it('網站更新後直接儲存：用自己的版本覆蓋，標記清除', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'mine' })
    store.siteSet(makeCookie({ name: 'theme', value: 'dark' }))

    await wb.save(view('theme').identity)
    await flushEvents()

    expect(store.find('theme')?.value).toBe('mine')
    expect(view('theme')).toMatchObject({ cookie: { value: 'mine' }, hasPendingEdit: false, siteChange: null })
  })

  it.each(['immediate', 'late'] as const)('擴充功能自己儲存後，不會出現標記（事件 %s 送達）', async (timing) => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' }), makeCookie({ name: 'lang', value: 'en' })])
    store.ownWriteEvents = timing
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'dark' })
    await wb.edit(view('lang').identity, { name: 'locale' })

    await wb.save(view('theme').identity)
    await wb.save(view('lang').identity)
    // 儲存之後又有新的未儲存修改：較晚送達的自己寫入事件不能把它標成網站更新
    await wb.edit(view('theme').identity, { value: 'dim' })
    await flushEvents()

    expect(listOf(wb)).toEqual(['locale', 'theme'])
    expect(view('theme')).toMatchObject({ cookie: { value: 'dark' }, withPendingEdit: { value: 'dim' }, siteChange: null })
    expect(view('locale').siteChange).toBeNull()
  })

  it('讀取期間擴充功能自己寫入了 cookie，讀取完成後清單仍反映寫入結果', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    // 事件在寫入完成前送達、被當成自己的寫入略過，只能靠重新讀取校正
    store.ownWriteEvents = 'immediate'
    await wb.load({ url: PAGE })
    const release = store.pauseGetAll()
    const switching = wb.setScope('site')

    await wb.edit(view('theme').identity, { name: 'color_theme' })
    await wb.save(view('theme').identity)
    release()
    await switching
    await flushEvents()

    expect(listOf(wb)).toEqual(['color_theme'])
  })

  it('網站刪除了有未儲存修改的 cookie：留在清單上並標示，儲存會重新建立', async () => {
    const theme = makeCookie({ name: 'theme', value: 'light' })
    const { wb, store, view } = setup([theme, makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'mine' })

    store.siteRemove(theme)

    expect(view('theme')).toMatchObject({ withPendingEdit: { value: 'mine' }, siteChange: 'removed' })
    expect(ready(wb.getState()).savedCount).toBe(1)

    await wb.save(view('theme').identity)
    await flushEvents()

    expect(store.find('theme')?.value).toBe('mine')
    expect(view('theme')).toMatchObject({ hasPendingEdit: false, siteChange: null })
    expect(ready(wb.getState()).savedCount).toBe(2)
  })

  it('網站刪除了有未儲存修改的 cookie 後捨棄修改，這一筆從清單移除', async () => {
    const theme = makeCookie({ name: 'theme', value: 'light' })
    const { wb, store, view } = setup([theme, makeCookie({ name: 'a' })])
    await wb.load({ url: PAGE })
    await wb.edit(view('theme').identity, { value: 'mine' })
    store.siteRemove(theme)

    await wb.discard(view('theme').identity)

    expect(listOf(wb)).toEqual(['a'])
  })

  it.each(['immediate', 'late'] as const)('搜尋取代與復原逐筆寫入時，不會出現標記（事件 %s 送達）', async (timing) => {
    const { wb, store, view } = setup([
      makeCookie({ name: 'token_a', value: '1' }),
      makeCookie({ name: 'token_b', value: '2' }),
      makeCookie({ name: 'token_c', value: '3' }),
    ])
    store.ownWriteEvents = timing
    await wb.load({ url: PAGE })
    await wb.edit(view('token_a').identity, { httpOnly: true })
    wb.setSearch({ query: 'token' })
    wb.setReplaceValue('X')

    await wb.replaceAll()
    await flushEvents()
    expect(ready(wb.getState()).cookies.map((v) => v.siteChange)).toEqual([null, null, null])

    await wb.undo()
    await flushEvents()
    expect(ready(wb.getState()).cookies.map((v) => [v.cookie.value, v.siteChange])).toEqual([
      ['1', null],
      ['2', null],
      ['3', null],
    ])
  })

  it('載入期間網站新增了 cookie，載入完成後清單包含它', async () => {
    const { wb, store } = setup([makeCookie({ name: 'a' })])
    const release = store.pauseGetAll()
    const loading = wb.load({ url: PAGE })

    store.siteSet(makeCookie({ name: 'added' }))
    release()
    await loading

    expect(listOf(wb)).toEqual(['a', 'added'])
  })
})
