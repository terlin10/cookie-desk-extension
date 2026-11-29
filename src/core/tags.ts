import { cookieSize, effectiveSameSite, type Cookie, type SameSiteChoice } from './cookie'
import { describeExpiry, type Expiry } from './expiry'
import type { ValueDecoding, ValueFormat } from './value-decoding'

/**
 * 屬性 tag：以資料描述，文字由介面依語言產生。emphasis 表示用強調色的旗標。
 * format 是值解碼的格式 tag，用和旗標不同的顏色標示，點擊打開「解碼」分頁。
 */
export type AttributeTag =
  | { kind: 'format'; format: ValueFormat; emphasis: false }
  | { kind: 'domain'; value: string; emphasis: false }
  | { kind: 'path'; value: string; emphasis: false }
  | { kind: 'expires'; expiry: Expiry; at: number | null; emphasis: false }
  | { kind: 'httpOnly'; emphasis: true }
  | { kind: 'secure'; emphasis: true }
  | { kind: 'sameSite'; value: SameSiteChoice; emphasis: false }
  | { kind: 'partitioned'; emphasis: true }
  | { kind: 'hostOnly'; emphasis: false }
  | { kind: 'size'; bytes: number; emphasis: false }

export function tagsOf(c: Cookie, now: number, decoding: ValueDecoding | null): AttributeTag[] {
  const tags: AttributeTag[] = decoding ? [{ kind: 'format', format: decoding.format, emphasis: false }] : []
  tags.push(
    { kind: 'domain', value: c.domain, emphasis: false },
    { kind: 'path', value: c.path, emphasis: false },
    { kind: 'expires', expiry: describeExpiry(c.expires, now), at: c.expires, emphasis: false },
  )
  if (c.httpOnly) tags.push({ kind: 'httpOnly', emphasis: true })
  if (c.secure) tags.push({ kind: 'secure', emphasis: true })
  tags.push({ kind: 'sameSite', value: effectiveSameSite(c.sameSite), emphasis: false })
  if (c.partitioned) tags.push({ kind: 'partitioned', emphasis: true })
  if (c.hostOnly) tags.push({ kind: 'hostOnly', emphasis: false })
  tags.push({ kind: 'size', bytes: cookieSize(c), emphasis: false })
  return tags
}
