import { cookieIdentity, storedDomain, type Cookie } from './cookie'

/**
 * 未儲存修改：可以修改的欄位。storeId 不能改；partitionKey 不直接修改，而是跟著 Partitioned 由
 * applyPatch 依目前頂層網站產生或移除。
 */
export type CookiePatch = Partial<Omit<Cookie, 'storeId' | 'partitionKey'>>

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

/**
 * 套用未儲存修改。Partitioned 改變時，partitionKey 跟著改：開啟時以目前頂層網站（schemeful site）
 * 作為 partitionKey，關閉時移除。
 */
export function applyPatch(cookie: Cookie, patch: CookiePatch | undefined, topLevelSite: string): Cookie {
  if (!patch) return cookie
  const next: Cookie = { ...cookie, ...patch }
  if (next.partitioned === cookie.partitioned) return next
  if (next.partitioned) return { ...next, partitionKey: { topLevelSite } }
  const { partitionKey: _k, ...unpartitioned } = next
  return unpartitioned
}

/** 只保留可以修改的欄位（新 cookie 轉成未儲存修改時，去掉 storeId 與 partitionKey）。 */
export function editableFields(c: CookiePatch | Cookie): CookiePatch {
  const { storeId: _s, partitionKey: _k, ...rest } = c as Cookie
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
