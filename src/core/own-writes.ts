import { cookieIdentity, sameCookie, type Cookie } from './cookie'
import { predictedIdentity } from './cookie-patch'
import type { CookieChange, CookieStore } from './ports'

/**
 * 自己寫入的追蹤：包住 CookieStore 的寫入與刪除，辨認哪些變更事件是自己造成的，
 * 並記錄瀏覽器狀態的變化次數，讓讀取流程知道讀到的清單是否可能已過期。
 *
 * 辨認分兩種時機：寫入期間送達的事件，依寫入中的 Cookie 身分略過；寫入完成後才送達的，
 * 依記下的寫入結果比對，每筆結果只認一次。
 */
export function createOwnWrites(cookieStore: CookieStore) {
  /** 正在寫入或刪除的 Cookie 身分（計數） */
  const inFlight = new Map<string, number>()
  /** 寫入完成的結果（null 表示刪除） */
  const echoes = new Map<string, Cookie | null>()
  /** 瀏覽器狀態改變的次數：自己的寫入完成、收到變更事件 */
  let changes = 0

  const track = async <R>(identities: string[], write: () => Promise<R>): Promise<R> => {
    identities.forEach((id) => inFlight.set(id, (inFlight.get(id) ?? 0) + 1))
    try {
      return await write()
    } finally {
      for (const id of identities) {
        const left = (inFlight.get(id) ?? 1) - 1
        if (left) inFlight.set(id, left)
        else inFlight.delete(id)
      }
      changes++
    }
  }

  const isEcho = (identity: string, { removed, cookie }: CookieChange) => {
    if (!echoes.has(identity)) return false
    const echo = echoes.get(identity)!
    const matches = removed ? echo === null : echo !== null && sameCookie(echo, cookie)
    if (matches) echoes.delete(identity)
    return matches
  }

  return {
    /** 工作台所有的寫入與刪除都經過這裡 */
    store: {
      async set(c: Cookie) {
        const result = await track([cookieIdentity(c), predictedIdentity(c)], () => cookieStore.set(c))
        if (result.ok) echoes.set(cookieIdentity(result.cookie), result.cookie)
        return result
      },
      async remove(c: Cookie) {
        const result = await track([cookieIdentity(c)], () => cookieStore.remove(c))
        if (result.ok) echoes.set(cookieIdentity(c), null)
        return result
      },
    } satisfies Pick<CookieStore, 'set' | 'remove'>,

    /**
     * 收到變更事件時呼叫，每筆事件只呼叫一次：有副作用，會計入一次瀏覽器變化，並消耗對應的寫入結果。
     * 回傳它是不是自己造成的。
     */
    isOwnChange(change: CookieChange): boolean {
      changes++
      const identity = cookieIdentity(change.cookie)
      return inFlight.has(identity) || isEcho(identity, change)
    },

    /** 開始讀取時呼叫；回傳的函式回答「從現在起瀏覽器狀態有沒有改變」 */
    watchChanges(): () => boolean {
      const before = changes
      return () => changes !== before
    },

    /** 重新載入時，先前記下的寫入結果不再需要 */
    forgetEchoes() {
      echoes.clear()
    },
  }
}

export type OwnWrites = ReturnType<typeof createOwnWrites>
