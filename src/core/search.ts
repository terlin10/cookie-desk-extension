import type { Cookie } from './cookie'

export interface SearchCriteria {
  query: string
  caseSensitive: boolean
  regex: boolean
  /** 一併比對 value（預設只比對 name） */
  includeValue: boolean
  /** 一併比對 domain */
  includeDomain: boolean
}

export const EMPTY_SEARCH: SearchCriteria = {
  query: '',
  caseSensitive: false,
  regex: false,
  includeValue: false,
  includeDomain: false,
}

/** 文字中符合的片段，[start, end) */
export interface MatchRange {
  start: number
  end: number
}

export type CompiledSearch =
  | { kind: 'all' }
  | { kind: 'invalid'; message: string }
  | { kind: 'pattern'; pattern: RegExp; criteria: SearchCriteria }

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 把搜尋條件編譯成比對用的 pattern；regex 寫錯時回報錯誤，清單維持不篩選。 */
export function compileSearch(criteria: SearchCriteria): CompiledSearch {
  if (!criteria.query) return { kind: 'all' }
  const source = criteria.regex ? criteria.query : escapeRegExp(criteria.query)
  try {
    return { kind: 'pattern', pattern: new RegExp(source, criteria.caseSensitive ? 'g' : 'gi'), criteria }
  } catch (e) {
    return { kind: 'invalid', message: e instanceof Error ? e.message : String(e) }
  }
}

function test(pattern: RegExp, text: string): boolean {
  pattern.lastIndex = 0
  return pattern.test(text)
}

export function matchesCookie(search: CompiledSearch, c: Cookie): boolean {
  if (search.kind !== 'pattern') return true
  const { pattern, criteria } = search
  return (
    test(pattern, c.name) ||
    (criteria.includeValue && test(pattern, c.value)) ||
    (criteria.includeDomain && test(pattern, c.domain))
  )
}

/** value 中符合的片段，供介面高亮；沒有比對 value 時為空。 */
export function valueMatchRanges(search: CompiledSearch, value: string): MatchRange[] {
  if (search.kind !== 'pattern' || !search.criteria.includeValue) return []
  const ranges: MatchRange[] = []
  for (const m of value.matchAll(search.pattern)) {
    if (m[0]) ranges.push({ start: m.index, end: m.index + m[0].length })
  }
  return ranges
}
