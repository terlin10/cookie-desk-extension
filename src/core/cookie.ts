/** Chrome 寫回時需要區分「未指定」，介面上視同 Lax。 */
export type SameSite = 'Lax' | 'Strict' | 'None' | 'Unspecified'

export interface PartitionKey {
  topLevelSite: string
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
  return JSON.stringify([c.storeId, c.name, c.domain, c.path, c.partitionKey?.topLevelSite ?? null])
}

/** 介面上顯示的 SameSite：未指定時視同 Lax。 */
export function effectiveSameSite(s: SameSite): Exclude<SameSite, 'Unspecified'> {
  return s === 'Unspecified' ? 'Lax' : s
}

const encoder = new TextEncoder()

/** cookie 大小：name 與 value 的 UTF-8 位元組數。 */
export function cookieSize(c: Pick<Cookie, 'name' | 'value'>): number {
  return encoder.encode(c.name).length + encoder.encode(c.value).length
}
