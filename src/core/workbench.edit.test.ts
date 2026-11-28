import { describe, expect, it } from 'vitest'
import type { Cookie } from './cookie'
import type { CookiePatch } from './workbench'
import { makeCookie } from './testing/fakes'
import { FakeSettingsStorage } from './testing/fakes'
import { PAGE, setup } from './testing/harness'

describe('Cookie 工作台：編輯主要欄位與儲存', () => {
  it('編輯 value 後，這筆 cookie 有未儲存修改，畫面顯示新值，瀏覽器裡仍是舊值', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })

    wb.edit(view('theme').identity, { value: 'dark' })

    expect(view('theme').draft.value).toBe('dark')
    expect(view('theme').dirty).toBe(true)
    expect(view('theme').tags.find((t) => t.kind === 'size')).toMatchObject({ bytes: 'theme'.length + 'dark'.length })
    expect(store.find('theme')?.value).toBe('light')
  })

  it('把 value 改回原值，就不再有未儲存修改', async () => {
    const { wb, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })

    wb.edit(view('theme').identity, { value: 'dark' })
    wb.edit(view('theme').identity, { value: 'light' })

    expect(view('theme').dirty).toBe(false)
  })

  it('儲存後寫入瀏覽器、清除未儲存修改，並通知已儲存', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    wb.edit(view('theme').identity, { value: 'dark' })

    await wb.save(view('theme').identity)

    expect(store.find('theme')?.value).toBe('dark')
    expect(view('theme').dirty).toBe(false)
    expect(view('theme').cookie.value).toBe('dark')
    expect(wb.getState()).toMatchObject({ notice: { kind: 'saved', name: 'theme' } })
  })

  it('捨棄後回到最後一次儲存的狀態，不寫入瀏覽器', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    wb.edit(view('theme').identity, { value: 'dark' })

    wb.discard(view('theme').identity)

    expect(view('theme').draft.value).toBe('light')
    expect(view('theme').dirty).toBe(false)
    expect(store.setCalls).toBe(0)
  })

  it.each<[string, Partial<Cookie> & { name: string }, CookiePatch, string]>([
    ['__Host- 前綴關閉 Secure', { name: '__Host-csrf', secure: true }, { secure: false }, 'hostPrefix'],
    ['__Host- 前綴取消 HostOnly', { name: '__Host-csrf', secure: true }, { hostOnly: false }, 'hostPrefix'],
    ['__Secure- 前綴關閉 Secure', { name: '__Secure-id', secure: true }, { secure: false }, 'securePrefix'],
    ['SameSite=None 卻沒開 Secure', { name: 'x', secure: true, sameSite: 'None' }, { secure: false }, 'sameSiteNoneInsecure'],
    ['Partitioned 卻沒開 Secure', { name: 'x', secure: true, partitioned: true }, { secure: false }, 'partitionedInsecure'],
  ])('驗證不通過（%s）時不寫入，並在這筆 cookie 上回報原因', async (_label, cookie, patch, rule) => {
    const { wb, store, view } = setup([makeCookie(cookie)])
    await wb.load({ url: PAGE })
    wb.edit(view(cookie.name).identity, patch)

    await wb.save(view(cookie.name).identity)

    expect(store.setCalls).toBe(0)
    expect(view(cookie.name).dirty).toBe(true)
    expect(view(cookie.name).error).toEqual({ kind: 'validation', rule })
  })

  it('瀏覽器拒絕寫入時，保留未儲存修改並回報原因，不顯示已儲存', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    wb.edit(view('theme').identity, { value: 'dark' })
    store.rejectNextSet = 'Failed to parse or set cookie'

    await wb.save(view('theme').identity)

    expect(store.find('theme')?.value).toBe('light')
    expect(view('theme').draft.value).toBe('dark')
    expect(view('theme').error).toEqual({ kind: 'rejected', reason: 'Failed to parse or set cookie' })
    expect(wb.getState()).toMatchObject({ notice: null })
  })

  it('儲存失敗後再次編輯，錯誤會清除', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'theme', value: 'light' })])
    await wb.load({ url: PAGE })
    wb.edit(view('theme').identity, { value: 'dark' })
    store.rejectNextSet = 'nope'
    await wb.save(view('theme').identity)

    wb.edit(view('theme').identity, { value: 'dim' })

    expect(view('theme').error).toBeNull()
  })

  describe('重新開啟 popup', () => {
    const cookies = () => [makeCookie({ name: 'theme', value: 'light' }), makeCookie({ name: 'lang', value: 'en' })]

    it('未儲存修改會從 session 區還原', async () => {
      const storage = new FakeSettingsStorage()
      const first = setup(cookies(), storage)
      await first.wb.load({ url: PAGE })
      await first.wb.edit(first.view('theme').identity, { value: 'dark' })

      const reopened = setup(cookies(), storage)
      await reopened.wb.load({ url: PAGE })

      expect(reopened.view('theme').dirty).toBe(true)
      expect(reopened.view('theme').draft.value).toBe('dark')
      expect(reopened.view('lang').dirty).toBe(false)
    })

    it('儲存或捨棄過的修改，重新開啟後不會再出現', async () => {
      const storage = new FakeSettingsStorage()
      const first = setup(cookies(), storage)
      await first.wb.load({ url: PAGE })
      await first.wb.edit(first.view('theme').identity, { value: 'dark' })
      await first.wb.edit(first.view('lang').identity, { value: 'fr' })
      await first.wb.save(first.view('theme').identity)
      await first.wb.discard(first.view('lang').identity)

      const reopened = setup(first.store.cookies, storage)
      await reopened.wb.load({ url: PAGE })

      expect(reopened.view('theme').dirty).toBe(false)
      expect(reopened.view('lang').dirty).toBe(false)
    })

    it('網站已經把值改成和未儲存修改相同時，不算未儲存修改', async () => {
      const storage = new FakeSettingsStorage()
      const first = setup(cookies(), storage)
      await first.wb.load({ url: PAGE })
      await first.wb.edit(first.view('theme').identity, { value: 'dark' })

      const reopened = setup([makeCookie({ name: 'theme', value: 'dark' })], storage)
      await reopened.wb.load({ url: PAGE })

      expect(reopened.view('theme').dirty).toBe(false)
    })
  })
})
