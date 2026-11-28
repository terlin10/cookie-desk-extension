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
export function validateCookie(cookie: Cookie, original: Pick<Cookie, 'name'> | null): ValidationRule | null {
  if (!cookie.name.trim() && cookie.name !== original?.name) return 'emptyName'
  if (cookie.name.startsWith('__Host-') && (!cookie.secure || !cookie.hostOnly || cookie.path !== '/')) return 'hostPrefix'
  if (cookie.name.startsWith('__Secure-') && !cookie.secure) return 'securePrefix'
  if (cookie.sameSite === 'None' && !cookie.secure) return 'sameSiteNoneInsecure'
  if (cookie.partitioned && !cookie.secure) return 'partitionedInsecure'
  return null
}
