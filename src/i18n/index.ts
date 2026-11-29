import { computed, readonly, ref } from 'vue'
import type { Expiry, RelativeTime } from '../core/expiry'
import type { Locale } from '../core/preferences'
import { en, zhTW, type Message, type MessageKey, type Messages } from './messages'

const dictionaries: Record<Locale, Messages> = { 'zh-TW': zhTW, en }

/** 目前的介面語言；由工作台的語言設定決定（見 ui/preferences.ts） */
const locale = ref<Locale>('en')

/** 切換介面語言；所有文字、相對時間、複數與日期格式立即跟著改變 */
export function setLocale(next: Locale) {
  locale.value = next
}

type Params = Record<string, string | number>

function pick(message: Message, loc: Locale, params?: Params): string {
  if (typeof message === 'string') return message
  const count = params?.count
  if (typeof count !== 'number') return message.other
  return message[new Intl.PluralRules(loc).select(count)] ?? message.other
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in params ? String(params[key]) : m))
}

export function useI18n() {
  const t = (key: MessageKey, params?: Params) =>
    interpolate(pick(dictionaries[locale.value][key], locale.value, params), params)

  const relativeFormat = computed(() => new Intl.RelativeTimeFormat(locale.value, { numeric: 'always' }))
  const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }))

  const formatExpiry = (expiry: Expiry) => {
    if (expiry.state === 'session') return t('tag.session')
    if (expiry.state === 'expired') return t('tag.expired')
    return formatRelative(expiry)
  }

  /** 相對時間，value 為負時顯示成過去，例如「1 小時前」 */
  const formatRelative = (time: RelativeTime) => relativeFormat.value.format(time.value, time.unit)

  const formatDateTime = (ms: number) => dateFormat.value.format(ms)

  const listFormat = computed(() => new Intl.ListFormat(locale.value, { style: 'short', type: 'conjunction' }))
  /** 依語言串接清單，例如「a、b 和 c」／「a, b, & c」 */
  const formatList = (items: string[]) => listFormat.value.format(items)

  return { locale: readonly(locale), t, formatExpiry, formatRelative, formatDateTime, formatList }
}
