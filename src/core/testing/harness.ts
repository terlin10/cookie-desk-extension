import type { Cookie } from '../cookie'
import { createWorkbench, type CookieView, type WorkbenchState } from '../workbench'
import { FakeCookieStore, FakeSettingsStorage, FixedClock, makeCookie } from './fakes'

export const NOW = Date.UTC(2026, 10, 28, 12, 0, 0)
export const PAGE = 'https://app.example.com/dashboard'

export function ready(state: WorkbenchState) {
  if (state.status !== 'ready') throw new Error(`預期 ready，實際是 ${state.status}`)
  return state
}

/**
 * 建立工作台與假的瀏覽器介面層；傳入同一個 storage 可模擬重新開啟 popup。
 * browserLanguage 是瀏覽器的語言（navigator.language），預設 en-US。
 */
export function setup(
  cookies: Cookie[] = [makeCookie({ name: 'a' })],
  storage = new FakeSettingsStorage(),
  { browserLanguage = 'en-US' }: { browserLanguage?: string } = {},
) {
  const store = new FakeCookieStore(cookies)
  const clock = new FixedClock(NOW)
  const wb = createWorkbench({ cookieStore: store, clock, storage, browserLanguage })
  const view = (name: string): CookieView => {
    const v = ready(wb.getState()).cookies.find((c) => c.cookie.name === name)
    if (!v) throw new Error(`清單中沒有 ${name}`)
    return v
  }
  return { store, storage, clock, wb, view }
}
