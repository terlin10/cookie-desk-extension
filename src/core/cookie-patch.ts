import { cookieIdentity, storedDomain, type Cookie } from './cookie'

/**
 * 未儲存修改：可以修改的欄位。storeId 與 partitionKey 不能改；Partitioned 需要依頂層網站產生
 * partitionKey，由 ticket 02 開放。
 */
export type CookiePatch = Partial<Omit<Cookie, 'storeId' | 'partitionKey' | 'partitioned'>>

/** 去掉和 base 相同的欄位；改回原值的欄位不算未儲存修改。 */
export function withoutUnchanged(base: Cookie, patch: CookiePatch): CookiePatch {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) {
    if (base[k as keyof Cookie] !== v) out[k] = v
  }
  return out as CookiePatch
}

/** cookie value 不能含有換行。 */
export const stripNewlines = (value: string) => value.replace(/[\r\n]+/g, '')

export function normalizePatch(patch: CookiePatch): CookiePatch {
  return patch.value === undefined ? patch : { ...patch, value: stripNewlines(patch.value) }
}

export const applyPatch = (cookie: Cookie, patch: CookiePatch | undefined): Cookie =>
  patch ? { ...cookie, ...patch } : cookie

/** 只保留可以修改的欄位（新 cookie 轉成未儲存修改時，去掉 storeId 等不可修改的欄位）。 */
export function editableFields(c: CookiePatch | Cookie): CookiePatch {
  const { storeId: _s, partitionKey: _k, partitioned: _p, ...rest } = c as Cookie
  return rest
}

/** 去掉 value：搜尋取代與它的復原只動 value，其他欄位的未儲存修改保留。 */
export function withoutValue(patch: CookiePatch | undefined): CookiePatch {
  const { value: _v, ...rest } = patch ?? {}
  return rest
}

/** 寫入後瀏覽器會存成的 Cookie（非 HostOnly 的 domain 會補上前導點）。 */
export const asStored = (c: Cookie): Cookie => ({ ...c, domain: storedDomain(c) })

/** 寫入後瀏覽器會存成的 Cookie 身分。 */
export const predictedIdentity = (c: Cookie) => cookieIdentity(asStored(c))
