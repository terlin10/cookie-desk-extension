import { describe, expect, it } from 'vitest'
import { FakeSettingsStorage } from './testing/fakes'
import { setup } from './testing/harness'

describe('Cookie 工作台：語言與主題設定', () => {
  it.each([
    ['zh-TW', 'zh-TW'],
    ['zh-CN', 'zh-TW'],
    ['zh', 'zh-TW'],
    ['ZH-hk', 'zh-TW'],
    ['en-US', 'en'],
    ['ja', 'en'],
    ['', 'en'],
  ] as const)('沒有設定過時是「自動」，瀏覽器語言 %s 顯示 %s', async (browserLanguage, locale) => {
    const { wb } = setup([], undefined, { browserLanguage })

    await wb.loadPreferences()

    expect(wb.getPreferences()).toEqual({ language: 'auto', theme: 'system', locale })
  })

  it('選定語言後立即套用，通知訂閱者，並在重新打開 popup 後保留', async () => {
    const storage = new FakeSettingsStorage()
    const { wb } = setup([], storage, { browserLanguage: 'zh-TW' })
    await wb.loadPreferences()
    const seen: string[] = []
    wb.subscribePreferences((p) => seen.push(p.locale))

    await wb.setLanguage('en')

    expect(wb.getPreferences()).toEqual({ language: 'en', theme: 'system', locale: 'en' })
    expect(seen).toEqual(['en'])

    const reopened = setup([], storage, { browserLanguage: 'zh-TW' }).wb
    await reopened.loadPreferences()
    expect(reopened.getPreferences()).toEqual({ language: 'en', theme: 'system', locale: 'en' })
  })

  it('主題存進 sync 區，和語言放在一起', async () => {
    const storage = new FakeSettingsStorage()
    const { wb } = setup([], storage)
    await wb.loadPreferences()

    await wb.setTheme('dark')

    expect(wb.getPreferences()).toEqual({ language: 'auto', theme: 'dark', locale: 'en' })
    expect(await storage.sync.get('preferences')).toEqual({ language: 'auto', theme: 'dark' })
  })

  it('sync 區裡有不認得的值時，退回「自動」與「跟隨系統」', async () => {
    const storage = new FakeSettingsStorage()
    await storage.sync.set('preferences', { language: 'fr', theme: 'sepia' })
    const { wb } = setup([], storage, { browserLanguage: 'zh-TW' })

    await wb.loadPreferences()

    expect(wb.getPreferences()).toEqual({ language: 'auto', theme: 'system', locale: 'zh-TW' })
  })

  it('讀不到 sync 區時，仍依瀏覽器語言套用「自動」', async () => {
    const storage = new FakeSettingsStorage()
    storage.sync.failNextGet = new Error('storage 無法使用')
    const { wb } = setup([], storage, { browserLanguage: 'zh-TW' })
    const seen: string[] = []
    wb.subscribePreferences((p) => seen.push(p.locale))

    await wb.loadPreferences()

    expect(seen).toEqual(['zh-TW'])
  })
})
