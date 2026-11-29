export type RelativeUnit = 'minute' | 'hour' | 'day' | 'month' | 'year'

/** 相對時間：value 為負表示過去，可直接交給 Intl.RelativeTimeFormat。 */
export interface RelativeTime {
  value: number
  unit: RelativeUnit
}

export type Expiry = { state: 'session' } | { state: 'expired' } | ({ state: 'remaining' } & RelativeTime)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 一段時間差（毫秒）的相對時間描述，至少 1 分鐘。 */
export function relativeTime(delta: number): RelativeTime {
  const sign = delta < 0 ? -1 : 1
  const span = Math.abs(delta)
  const of = (value: number, unit: RelativeUnit): RelativeTime => ({ value: sign * value, unit })
  if (span < HOUR) return of(Math.max(1, Math.round(span / MINUTE)), 'minute')
  if (span < DAY) return of(Math.round(span / HOUR), 'hour')
  const days = span / DAY
  if (days < 60) return of(Math.round(days), 'day')
  if (days < 730) return of(Math.round(days / 30), 'month')
  return of(Math.round(days / 365), 'year')
}

/** 到期時間相對於現在的描述，供介面以相對時間顯示。 */
export function describeExpiry(expires: number | null, now: number): Expiry {
  if (expires === null) return { state: 'session' }
  const left = expires - now
  if (left <= 0) return { state: 'expired' }
  return { state: 'remaining', ...relativeTime(left) }
}
