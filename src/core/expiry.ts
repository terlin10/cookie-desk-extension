export type RelativeUnit = 'minute' | 'hour' | 'day' | 'month' | 'year'

export type Expiry =
  | { state: 'session' }
  | { state: 'expired' }
  | { state: 'remaining'; value: number; unit: RelativeUnit }

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 到期時間相對於現在的描述，供介面以相對時間顯示。 */
export function describeExpiry(expires: number | null, now: number): Expiry {
  if (expires === null) return { state: 'session' }
  const left = expires - now
  if (left <= 0) return { state: 'expired' }
  if (left < HOUR) return { state: 'remaining', value: Math.max(1, Math.round(left / MINUTE)), unit: 'minute' }
  if (left < DAY) return { state: 'remaining', value: Math.round(left / HOUR), unit: 'hour' }
  const days = left / DAY
  if (days < 60) return { state: 'remaining', value: Math.round(days), unit: 'day' }
  if (days < 730) return { state: 'remaining', value: Math.round(days / 30), unit: 'month' }
  return { state: 'remaining', value: Math.round(days / 365), unit: 'year' }
}
