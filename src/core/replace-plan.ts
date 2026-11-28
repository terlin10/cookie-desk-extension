import { cookieIdentity, type Cookie } from './cookie'

export interface ReplacePlanInput {
  /** 目前顯示的 cookie（不含新 cookie） */
  shown: Cookie[]
  /** 正在儲存或刪除中的 Cookie 身分 */
  busy: ReadonlySet<string>
  /** 搜尋條件有效（regex 寫錯時清單不篩選，不能拿來取代全部） */
  searchValid: boolean
  value: string
  excluded: ReadonlySet<string>
}

export interface ReplacePlan {
  /** 候選：顯示中且沒在處理中的 cookie；只有搜尋條件有效且有取代值時才有 */
  candidates: Cookie[]
  /** 目標：候選 − 被排除的 − value 本來就等於取代值的 */
  targets: Cookie[]
}

/** 搜尋取代的計畫（純函式）。 */
export function planReplace({ shown, busy, searchValid, value, excluded }: ReplacePlanInput): ReplacePlan {
  const candidates =
    searchValid && value !== '' ? shown.filter((c) => !busy.has(cookieIdentity(c))) : []
  const targets = candidates.filter((c) => !excluded.has(cookieIdentity(c)) && c.value !== value)
  return { candidates, targets }
}
