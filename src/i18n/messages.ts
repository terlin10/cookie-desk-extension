/** 依複數規則挑選字串；`other` 必填。 */
export type PluralMessage = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
export type Message = string | PluralMessage

export const zhTW = {
  'header.count': '{count} 筆 cookie',
  'status.loading': '讀取中…',
  'status.error': '讀取 cookie 失敗：{message}',
  'empty.restricted.title': '此頁面無法存取 cookie',
  'empty.restricted.body': 'Chrome 不允許擴充功能讀取瀏覽器內部頁面與擴充功能商店的 cookie。',
  'empty.noCookies': '這個頁面沒有 cookie',
  'tag.path': 'Path {path}',
  'tag.session': 'Session',
  'tag.expired': '已過期',
  'tag.expiresAt': '到期：{date}',
  'tag.sessionHint': '瀏覽器關閉時失效',
  'tag.sameSite': 'SameSite={value}',
  'tag.size': '{bytes} B',
  'tag.sizeHint': 'name 與 value 的大小',
  'cookie.unsaved': '未儲存',
  'cookie.valueLabel': '{name} 的 value',
  'action.save': '儲存',
  'action.discard': '捨棄',
  'notice.saved': '已儲存 {name}',
  'error.prefix': '寫入失敗：{reason}',
  'error.rejectedUnknown': 'Chrome 拒絕寫入這個 cookie。',
  'error.emptyName': 'name 不可為空。',
  'error.hostPrefix': '__Host- 前綴的 cookie 必須開啟 Secure、設為 HostOnly，且 Path 為 /。',
  'error.securePrefix': '__Secure- 前綴的 cookie 必須開啟 Secure。',
  'error.sameSiteNoneInsecure': 'SameSite=None 必須同時開啟 Secure。',
  'error.partitionedInsecure': 'Partitioned 必須同時開啟 Secure。',
} as const satisfies Record<string, Message>

export type MessageKey = keyof typeof zhTW
export type Messages = Record<MessageKey, Message>

export const en: Messages = {
  'header.count': { one: '{count} cookie', other: '{count} cookies' },
  'status.loading': 'Loading…',
  'status.error': 'Failed to read cookies: {message}',
  'empty.restricted.title': 'Cookies are not accessible on this page',
  'empty.restricted.body': 'Chrome does not allow extensions to read cookies on internal browser pages or the Chrome Web Store.',
  'empty.noCookies': 'This page has no cookies',
  'tag.path': 'Path {path}',
  'tag.session': 'Session',
  'tag.expired': 'Expired',
  'tag.expiresAt': 'Expires {date}',
  'tag.sessionHint': 'Expires when the browser closes',
  'tag.sameSite': 'SameSite={value}',
  'tag.size': '{bytes} B',
  'tag.sizeHint': 'Size of name and value',
  'cookie.unsaved': 'Unsaved',
  'cookie.valueLabel': 'Value of {name}',
  'action.save': 'Save',
  'action.discard': 'Discard',
  'notice.saved': 'Saved {name}',
  'error.prefix': 'Could not save: {reason}',
  'error.rejectedUnknown': 'Chrome rejected this cookie.',
  'error.emptyName': 'Name cannot be empty.',
  'error.hostPrefix': 'Cookies with the __Host- prefix must be Secure, HostOnly, and have Path /.',
  'error.securePrefix': 'Cookies with the __Secure- prefix must be Secure.',
  'error.sameSiteNoneInsecure': 'SameSite=None requires Secure.',
  'error.partitionedInsecure': 'Partitioned requires Secure.',
}
