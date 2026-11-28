import type { Cookie } from './cookie'

export type ValidationRule =
  | 'emptyName'
  | 'hostPrefix'
  | 'securePrefix'
  | 'sameSiteNoneInsecure'
  | 'partitionedInsecure'

/**
 * 寫入前驗證，依序檢查，回傳第一條不通過的規則。
 * 原本就沒有 name 的 cookie（瀏覽器允許）不算違反 emptyName，只有把 name 改成空的才算。
 */
export function validateCookie(draft: Cookie, original: Pick<Cookie, 'name'> | null): ValidationRule | null {
  if (!draft.name.trim() && draft.name !== original?.name) return 'emptyName'
  if (draft.name.startsWith('__Host-') && (!draft.secure || !draft.hostOnly || draft.path !== '/')) return 'hostPrefix'
  if (draft.name.startsWith('__Secure-') && !draft.secure) return 'securePrefix'
  if (draft.sameSite === 'None' && !draft.secure) return 'sameSiteNoneInsecure'
  if (draft.partitioned && !draft.secure) return 'partitionedInsecure'
  return null
}
