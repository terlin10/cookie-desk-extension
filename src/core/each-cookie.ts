import type { Cookie } from './cookie'
import type { WriteError } from './workbench-types'

/** 逐筆執行時一筆的結果；成功時帶回這個操作的結果（例如瀏覽器實際存下的 cookie） */
export type ItemOutcome<T> = { ok: true; value: T } | { ok: false; error: WriteError }

export interface EachOutcome<T> {
  succeeded: { target: Cookie; value: T }[]
  failed: { target: Cookie; error: WriteError }[]
}

/** 刪除全部與搜尋取代共用：逐筆執行，一筆失敗不影響其他筆。 */
export async function runEach<T>(targets: Cookie[], run: (target: Cookie) => Promise<ItemOutcome<T>>): Promise<EachOutcome<T>> {
  const outcome: EachOutcome<T> = { succeeded: [], failed: [] }
  for (const target of targets) {
    const result = await run(target)
    if (result.ok) outcome.succeeded.push({ target, value: result.value })
    else outcome.failed.push({ target, error: result.error })
  }
  return outcome
}
