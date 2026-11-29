import { relativeTime, type RelativeTime } from './expiry'

/** 值解碼偵測到的格式；`urlJson`、`base64Json` 表示解碼後再是 JSON。 */
export type ValueFormat = 'jwt' | 'json' | 'url' | 'urlJson' | 'base64' | 'base64Json'

/** JWT 裡的時間 claim（`exp`、`iat`），at 為毫秒；expired 只在 `exp` 已經過去時為 true */
export interface JwtTime {
  claim: 'exp' | 'iat'
  at: number
  relative: RelativeTime
  expired: boolean
}

/** 值解碼的結果：JWT 分開提供 header 與 payload；其他格式提供解碼後的文字（JSON 已格式化）。 */
export type ValueDecoding =
  | { format: 'jwt'; header: string; payload: string; times: JwtTime[] }
  | { format: Exclude<ValueFormat, 'jwt'>; text: string }

const TIME_CLAIMS = ['exp', 'iat'] as const

/** 依 JWT、JSON、URL encode、Base64 的順序偵測 value 的格式，第一個成功的就採用；無法辨識時回傳 null。 */
export function decodeValue(value: string, now: number): ValueDecoding | null {
  const jwt = decodeJwt(value, now)
  if (jwt) return jwt
  const json = parseJsonContainer(value)
  if (json) return { format: 'json', text: formatJson(json) }
  return decodeUrl(value) ?? decodeBase64Value(value)
}

/** 解碼後的文字如果是 JSON 就格式化並標成 jsonFormat，否則照原文標成 textFormat */
function textOrJson(text: string, textFormat: 'url' | 'base64', jsonFormat: 'urlJson' | 'base64Json'): ValueDecoding {
  const json = parseJsonContainer(text)
  return json ? { format: jsonFormat, text: formatJson(json) } : { format: textFormat, text }
}

function decodeBase64Value(value: string): ValueDecoding | null {
  if (value.length % 4 !== 0) return null
  const text = decodeBase64(value, false)
  if (text === null || !isPrintable(text)) return null
  return textOrJson(text, 'base64', 'base64Json')
}

/** 可列印的文字：除了 tab 與換行之外，沒有控制字元 */
function isPrintable(text: string): boolean {
  return text.length > 0 && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFD]/.test(text)
}

function decodeUrl(value: string): ValueDecoding | null {
  if (!/%[0-9A-Fa-f]{2}/.test(value)) return null
  let text: string
  try {
    text = decodeURIComponent(value)
  } catch {
    return null
  }
  return textOrJson(text, 'url', 'urlJson')
}

function decodeJwt(value: string, now: number): ValueDecoding | null {
  const parts = value.split('.')
  if (parts.length !== 3) return null
  const [rawHeader = '', rawPayload = '', signature = ''] = parts
  // 簽章不解碼，只確認是 base64url（alg 為 none 時可以是空的）
  if (!/^[A-Za-z0-9_-]*$/.test(signature)) return null
  const header = parseJsonObject(decodeBase64(rawHeader, true))
  if (!header || typeof header.alg !== 'string') return null
  const payload = parseJsonObject(decodeBase64(rawPayload, true))
  if (!payload) return null

  const times: JwtTime[] = []
  for (const claim of TIME_CLAIMS) {
    const seconds = payload[claim]
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) continue
    const at = seconds * 1000
    times.push({ claim, at, relative: relativeTime(at - now), expired: claim === 'exp' && at <= now })
  }
  return { format: 'jwt', header: formatJson(header), payload: formatJson(payload), times }
}

/** base64（url 為 true 時用 base64url）解成 UTF-8 文字；不是合法編碼或不是 UTF-8 時回傳 null */
function decodeBase64(text: string, url: boolean): string | null {
  const alphabet = url ? /^[A-Za-z0-9_-]+$/ : /^[A-Za-z0-9+/]+={0,2}$/
  if (!alphabet.test(text)) return null
  const standard = url ? text.replace(/-/g, '+').replace(/_/g, '/') : text
  try {
    const binary = atob(standard.padEnd(Math.ceil(standard.length / 4) * 4, '='))
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** 只把物件與陣列當成 JSON，避免數字、true 這類一般 value 都被標成 JSON */
function parseJsonContainer(text: string | null): object | null {
  if (text === null) return null
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null
  try {
    return JSON.parse(trimmed) as object
  } catch {
    return null
  }
}

function parseJsonObject(text: string | null): Record<string, unknown> | null {
  const parsed = parseJsonContainer(text)
  return parsed && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
}

function formatJson(value: object): string {
  return JSON.stringify(value, null, 2)
}
