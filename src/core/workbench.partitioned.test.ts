import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { PAGE, ready, setup } from './testing/harness'

const TOP_LEVEL_SITE = 'https://example.com'

describe('Cookie 工作台：Partitioned', () => {
  it('開啟 Partitioned 會以目前頂層網站作為 partitionKey，並以新 cookie 取代原本的', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'embed', value: 'v', secure: true })])
    await wb.load({ url: PAGE })

    await wb.edit(view('embed').identity, { partitioned: true })
    expect(view('embed').replacesCookie).toBe(true)
    await wb.save(view('embed').identity)

    expect(store.findAll('embed')).toEqual([
      expect.objectContaining({ value: 'v', partitioned: true, partitionKey: { topLevelSite: TOP_LEVEL_SITE } }),
    ])
    expect(view('embed').cookie.partitioned).toBe(true)
    expect(view('embed').hasPendingEdit).toBe(false)
  })

  it('關閉 Partitioned 會移除 partitionKey，並以新 cookie 取代原本的', async () => {
    const { wb, store, view } = setup([
      makeCookie({ name: 'embed', value: 'v', secure: true, partitioned: true, partitionKey: { topLevelSite: TOP_LEVEL_SITE } }),
    ])
    await wb.load({ url: PAGE })

    await wb.edit(view('embed').identity, { partitioned: false })
    expect(view('embed').replacesCookie).toBe(true)
    await wb.save(view('embed').identity)

    const [saved, ...rest] = store.findAll('embed')
    expect(rest).toEqual([])
    expect(saved).toMatchObject({ value: 'v', partitioned: false })
    expect(saved?.partitionKey).toBeUndefined()
    expect(view('embed').cookie.partitioned).toBe(false)
  })

  it('沒有開 Secure 就開啟 Partitioned 時不寫入，並回報原因', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'embed', secure: false })])
    await wb.load({ url: PAGE })

    await wb.edit(view('embed').identity, { partitioned: true })
    await wb.save(view('embed').identity)

    expect(store.findAll('embed')).toEqual([expect.objectContaining({ partitioned: false })])
    expect(view('embed').error).toEqual({ kind: 'validation', rule: 'partitionedInsecure' })
  })

  it('新 cookie 也能開啟 Partitioned', async () => {
    const { wb, store, view } = setup([])
    await wb.load({ url: PAGE })
    await wb.addCookie()

    await wb.edit('new', { name: 'fresh', partitioned: true })
    await wb.save('new')

    expect(store.find('fresh')).toMatchObject({ partitioned: true, partitionKey: { topLevelSite: TOP_LEVEL_SITE } })
    expect(view('fresh').cookie.partitioned).toBe(true)
  })

  it('復原開啟 Partitioned：原本的 cookie 回來，Partitioned 的被刪除', async () => {
    const { wb, store, view } = setup([makeCookie({ name: 'embed', value: 'v', secure: true })])
    await wb.load({ url: PAGE })
    await wb.edit(view('embed').identity, { partitioned: true })
    await wb.save(view('embed').identity)

    await wb.undo()

    expect(store.findAll('embed')).toEqual([expect.objectContaining({ partitioned: false })])
    expect(store.findAll('embed')[0]?.partitionKey).toBeUndefined()
  })

  it('同一個頂層網站下，hasCrossSiteAncestor 不同的同名 cookie 是兩筆，編輯其中一筆不影響另一筆', async () => {
    const key = (hasCrossSiteAncestor: boolean) => ({ topLevelSite: TOP_LEVEL_SITE, hasCrossSiteAncestor })
    const { wb, store } = setup([
      makeCookie({ name: 'embed', value: 'same-site', secure: true, partitioned: true, partitionKey: key(false) }),
      makeCookie({ name: 'embed', value: 'cross-site', secure: true, partitioned: true, partitionKey: key(true) }),
    ])
    await wb.load({ url: PAGE })
    const views = ready(wb.getState()).cookies
    expect(views).toHaveLength(2)
    const crossSite = views.find((v) => v.cookie.value === 'cross-site')!

    await wb.edit(crossSite.identity, { value: 'edited' })
    await wb.save(crossSite.identity)

    expect(store.findAll('embed').map((c) => [c.value, c.partitionKey?.hasCrossSiteAncestor]).sort()).toEqual([
      ['edited', true],
      ['same-site', false],
    ])
  })
})
