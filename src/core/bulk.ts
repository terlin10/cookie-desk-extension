import { cookieIdentity, type Cookie } from './cookie'
import type { WriteError } from './workbench-types'

/** 一筆的執行結果：成功時可帶回瀏覽器實際存下的 cookie */
export type ItemOutcome = { ok: true; cookie?: Cookie } | { ok: false; error: WriteError }

export interface BulkOutcome {
  /** 成功的對象（操作前的樣子），以及瀏覽器存下的結果 */
  succeeded: { target: Cookie; result: Cookie | undefined }[]
  failed: { target: Cookie; error: WriteError }[]
}

/** 逐筆執行，一筆失敗不影響其他筆。 */
export async function runEach(targets: Cookie[], run: (target: Cookie) => Promise<ItemOutcome>): Promise<BulkOutcome> {
  const outcome: BulkOutcome = { succeeded: [], failed: [] }
  for (const target of targets) {
    const result = await run(target)
    if (result.ok) outcome.succeeded.push({ target, result: result.cookie })
    else outcome.failed.push({ target, error: result.error })
  }
  return outcome
}

/** 搜尋取代的目標：候選 − 被排除的 − value 本來就等於取代值的。 */
export function planReplace(candidates: Cookie[], excluded: ReadonlySet<string>, value: string): Cookie[] {
  return candidates.filter((c) => !excluded.has(cookieIdentity(c)) && c.value !== value)
}
