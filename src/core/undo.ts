import { cookieIdentity, type Cookie } from './cookie'
import type { CookieStore } from './ports'
import type { UndoLabel } from './workbench-types'

/** 復原所需的資訊：操作前受影響 cookie 的狀態，以及操作新建立的 cookie。 */
export interface UndoRecord {
  /** 操作發生的網站；只在同一個網站提供復原 */
  host: string
  label: UndoLabel
  before: Cookie[]
  created: Cookie[]
}

/**
 * 建立復原快照（純函式）。created 中和 before 重複、或寫入前就已存在的身分不需要在復原時刪除，
 * 由 alreadyExists 判斷後排除。
 */
export function createUndoRecord(
  host: string,
  label: UndoLabel,
  before: Cookie[],
  created: Cookie[] = [],
  alreadyExists: (identity: string) => boolean = () => false,
): UndoRecord {
  const beforeIds = new Set(before.map(cookieIdentity))
  return {
    host,
    label,
    before,
    created: created.filter((c) => !beforeIds.has(cookieIdentity(c)) && !alreadyExists(cookieIdentity(c))),
  }
}

/** 復原會碰到的所有 cookie 身分（寫回的與刪除的）。 */
export const affectedIdentities = (record: UndoRecord) =>
  [...record.before, ...record.created].map(cookieIdentity)

/**
 * 依復原資訊重建：先寫回操作前的 cookie，再刪除操作新建立的
 * （和改 Cookie 身分時的順序一致，避免遺失資料）。
 */
export async function applyUndo(store: Pick<CookieStore, 'set' | 'remove'>, record: UndoRecord): Promise<{ failed: number; total: number }> {
  const restored = new Set(record.before.map(cookieIdentity))
  const toRemove = record.created.filter((c) => !restored.has(cookieIdentity(c)))
  let failed = 0
  for (const cookie of record.before) {
    if (!(await store.set(cookie)).ok) failed++
  }
  for (const cookie of toRemove) {
    if (!(await store.remove(cookie)).ok) failed++
  }
  return { failed, total: record.before.length + toRemove.length }
}
