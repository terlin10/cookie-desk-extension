/** Chrome 寫回時需要區分「未指定」，介面上視同 Lax。 */
export type SameSite = 'Lax' | 'Strict' | 'None' | 'Unspecified'

export interface PartitionKey {
  topLevelSite: string
  /** Chrome 130 起：cookie 是否在跨站的祖先框架中寫入；同一個 topLevelSite 下 true 與 false 是不同分區 */
  hasCrossSiteAncestor?: boolean
}

export interface Cookie {
  name: string
  value: string
  domain: string
  path: string
  /** epoch ms；null 表示 Session */
  expires: number | null
  httpOnly: boolean
  secure: boolean
  sameSite: SameSite
  hostOnly: boolean
  partitioned: boolean
  storeId: string
  partitionKey?: PartitionKey
}

/** Cookie 身分：name + domain + path + partitionKey（同一個 storeId 內）。 */
export function cookieIdentity(c: Pick<Cookie, 'name' | 'domain' | 'path' | 'storeId' | 'partitionKey'>): string {
  const partition = c.partitionKey ? [c.partitionKey.topLevelSite, c.partitionKey.hasCrossSiteAncestor ?? false] : null
  return JSON.stringify([c.storeId, c.name, c.domain, c.path, partition])
}

/** 兩筆 cookie 的所有欄位都相同（partitionKey 依 Cookie 身分的規則比較） */
export function sameCookie(a: Cookie, b: Cookie): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof Cookie)[])
  keys.delete('partitionKey')
  return cookieIdentity(a) === cookieIdentity(b) && [...keys].every((k) => a[k] === b[k])
}

/**
 * 瀏覽器實際存下的 domain：HostOnly 的 cookie 沒有前導點，其他的有。
 * 用來預測寫入後的 Cookie 身分。
 */
export function storedDomain(c: Pick<Cookie, 'domain' | 'hostOnly'>): string {
  const bare = c.domain.replace(/^\./, '')
  return c.hostOnly ? bare : `.${bare}`
}

/** 介面上可以選擇的 SameSite（未指定不是選項）。 */
export type SameSiteChoice = Exclude<SameSite, 'Unspecified'>

/** 介面上顯示的 SameSite：未指定時視同 Lax。 */
export function effectiveSameSite(s: SameSite): SameSiteChoice {
  return s === 'Unspecified' ? 'Lax' : s
}

const encoder = new TextEncoder()

/** cookie 大小：name 與 value 的 UTF-8 位元組數。 */
export function cookieSize(c: Pick<Cookie, 'name' | 'value'>): number {
  return encoder.encode(c.name).length + encoder.encode(c.value).length
}
