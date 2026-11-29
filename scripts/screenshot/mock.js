// 截圖用的 chrome.* 模擬，由 shoot.sh 注入 popup.html。不屬於擴充功能本身。
//
// 情境由 location.hash 指定（shoot.sh 的第二個參數），清單見下方 SCENARIOS：
//   site       切到「整個網站」
//   site-attr  切到「整個網站」，再展開 Partitioned cookie 的屬性
//   sync       編輯 session_id 後，模擬網站更新同一筆 cookie
//   jwt        打開 auth_token 的「解碼」分頁（JWT，exp 已過期）
//   b64        打開 prefs 的「解碼」分頁（Base64→JSON）
//   none       打開 session_id 的「解碼」分頁（無法解碼）
//   settings         打開 ⚙ 設定 popover
//   settings-switch  在設定 popover 裡切到 English 和深色
//   restricted       目前頁面是 chrome:// 這類無法存取的頁面
(() => {
  const PARTITION = { topLevelSite: 'https://example.com' }
  const mk = (o) => ({ value: 'v', path: '/', hostOnly: true, httpOnly: false, secure: true, sameSite: 'lax', session: true, storeId: '0', ...o })
  const b64url = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  const sec = Math.floor(Date.now() / 1000)
  const jwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: '42', name: 'Amy', iat: sec - 3600, exp: sec - 600 })}.c2lnbmF0dXJl`

  const cookies = [
    mk({ name: 'auth_token', value: jwt, domain: 'app.example.com' }),
    mk({ name: 'prefs', value: btoa(JSON.stringify({ theme: 'dark', lang: 'zh-TW' })), domain: 'app.example.com' }),
    mk({ name: 'session_id', value: 'abc123', domain: 'app.example.com', httpOnly: true }),
    mk({ name: '_ga', value: 'GA1.2.3', domain: '.example.com', hostOnly: false }),
    mk({ name: 'admin_token', value: 'zzz', domain: 'admin.example.com' }),
    mk({ name: 'api_key', value: 'k', domain: '.api.example.com', hostOnly: false }),
    mk({ name: 'embed_chips', value: 'part', domain: 'app.example.com', partitionKey: PARTITION }),
  ]

  const store = {}
  const area = { get: async (k) => (k in store ? { [k]: store[k] } : {}), set: async (o) => Object.assign(store, o) }
  const bareDomain = (c) => c.domain.replace(/^\./, '')
  const within = (host, domain) => host === domain || host.endsWith('.' + domain)
  /** cookie 的 domain 在 domain 底下（整個網站的查詢） */
  const under = (domain, c) => within(bareDomain(c), domain)
  /** 這個網址的請求會送出這筆 cookie（目前頁面的查詢） */
  const sentTo = (url, c) => {
    const host = new URL(url).hostname
    return c.hostOnly ? host === bareDomain(c) : within(host, bareDomain(c))
  }
  const listeners = []
  const pageUrl = location.hash === '#restricted' ? 'chrome://extensions/' : 'https://app.example.com/dashboard'

  window.chrome = {
    runtime: { id: 'mock', getURL: (p) => p },
    tabs: { query: async () => [{ id: 1, url: pageUrl }] },
    storage: { session: area, sync: area, local: area },
    cookies: {
      getAllCookieStores: async () => [{ id: '0', tabIds: [1] }],
      getAll: async (q) =>
        cookies
          .filter((c) => {
            if (c.partitionKey && !q.partitionKey) return false
            if (q.domain) return under(q.domain, c)
            if (q.url) return sentTo(q.url, c)
            if (q.name) return c.name === q.name
            return true
          })
          .map((c) => ({ ...c })),
      set: async (d) => ({ ...d }),
      onChanged: { addListener: (l) => listeners.push(l), removeListener: () => {} },
    },
  }
  window.browser = window.chrome

  const buttons = () => [...document.querySelectorAll('button')]
  const later = (ms, fn) => setTimeout(fn, ms)
  /** 把元素所在的那一列捲到畫面頂端（等畫面更新後再捲） */
  const reveal = (el) => later(50, () => el?.closest('li')?.scrollIntoView({ block: 'start' }))
  /** 點擊文字完全符合的按鈕（可再用 selector 縮小範圍），並把它所在的那一列捲進畫面 */
  const click = (re, selector = 'button') => {
    const b = [...document.querySelectorAll(selector)].find((x) => re.test(x.textContent.trim()))
    b?.click()
    reveal(b)
  }
  const toSite = () => buttons().find((b) => /整個網站|Whole site/.test(b.textContent))?.click()

  const SCENARIOS = {
    site: () => toSite(),
    'site-attr': () => {
      toSite()
      later(200, () => click(/^Partitioned$/))
    },
    sync: () => {
      const el = [...document.querySelectorAll('textarea, input')].find((e) => e.value === 'abc123')
      el.value = 'my-edit'
      el.dispatchEvent(new Event('input', { bubbles: true }))
      reveal(el)
      later(100, () => {
        const cookie = { ...cookies.find((c) => c.name === 'session_id'), value: 'from-site' }
        listeners.forEach((l) => l({ removed: false, cause: 'explicit', cookie }))
      })
    },
    jwt: () => click(/^JWT$/),
    b64: () => click(/^Base64→JSON$/),
    settings: () => click(/^$/, '[aria-haspopup="dialog"]'),
    'settings-switch': () => {
      click(/^$/, '[aria-haspopup="dialog"]')
      later(100, () => click(/^English$/))
      later(200, () => click(/^(深色|Dark)$/))
    },
    restricted: () => click(/^$/, '[aria-haspopup="dialog"]'),
    none: () => {
      click(/^HttpOnly$/)
      later(100, () => click(/^(解碼|Decoded)$/))
    },
  }

  const scenario = location.hash.slice(1)
  if (!scenario) return
  const run = SCENARIOS[scenario]
  if (!run) throw new Error(`未知的截圖情境：${scenario}（可用：${Object.keys(SCENARIOS).join('、')}）`)
  // 等第一次讀取完成、清單畫出來之後再操作
  later(300, run)
})()
