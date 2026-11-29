<p align="center">
  <img src="public/icon/128.png" width="96" height="96" alt="Cookie Desk 圖示">
</p>

<h1 align="center">Cookie Desk（Cookie 管理台）</h1>

<p align="center">點一下工具列圖示，就能檢視、編輯、新增、刪除目前網站的 cookie 的 Chrome 擴充功能。</p>

<p align="center">
  <img src="docs/images/popup.png" width="360" alt="Cookie Desk 的 popup：JWT 的值解碼">
  <img src="docs/images/popup-dark-en.png" width="360" alt="Cookie Desk 的 popup：英文介面與深色主題">
</p>

## 為什麼做這個

用 Chrome DevTools 管理 cookie 有幾個不方便的地方：

- 要先打開 DevTools、切到 Application › Cookies。
- 一次只能改一筆，刪錯了也沒辦法復原。
- JWT 或編碼過的 value 要另外複製到別的工具解碼。
- 修改 name、domain、path 時，DevTools 其實是建立了一筆新的 cookie，畫面上卻看不出來。

Cookie Desk 把這些事情集中在一個 popup 裡處理。

## 功能

- **範圍切換**：可以只看「目前頁面」實際會送出的 cookie，也可以看「整個網站」所有子網域的 cookie，包含 Partitioned（CHIPS）cookie。
- **直接編輯**：name、value 直接在清單上修改。domain、path、到期時間、HttpOnly、Secure、SameSite 等屬性以 tag 顯示，點擊 tag 就地展開編輯。修改會改變 Cookie 身分時，畫面會提示「會刪除原 cookie，並以新 cookie 取代」。
- **搜尋與取代**：依 name 搜尋，也可以比對 value 或 domain，支援 regex 和大小寫敏感。可以把所有符合條件的 cookie 的 value 一次取代成新值，也可以把個別幾筆排除。
- **新增、刪除、刪除全部**：「刪除全部」會先跳出確認視窗。
- **復原**：每一種會寫入的操作都可以復原一次。
- **值解碼**：自動辨識 JWT、JSON、URL encode、Base64，以唯讀方式顯示解碼結果。JWT 的 `exp`、`iat` 會換算成實際時間和相對時間，過期時另外標示。
- **網站同步**：編輯到一半時，如果網站也改了同一筆 cookie，畫面會提示，你可以選擇保留自己的修改或載入最新值。
- **語言與主題**：介面支援正體中文和 English，主題可選跟隨系統、淺色或深色。這兩項設定會跟著 Chrome 帳號同步。

## 安裝

目前還沒有上架 Chrome Web Store，需要從原始碼建置：

```sh
pnpm install
pnpm build
```

1. 打開 `chrome://extensions`，開啟右上角的「開發人員模式」。
2. 按「載入未封裝項目」，選擇 `dist/chrome-mv3`。

需要 Chrome 119 以上。

## 開發

| 指令 | 用途 |
| --- | --- |
| `pnpm dev` | 開發模式（WXT，修改後自動重新載入） |
| `pnpm build` | 建置到 `dist/chrome-mv3` |
| `pnpm zip` | 打包成上架用的 zip |
| `pnpm check` | typecheck、測試和 design token 檢查。pre-commit 也會自動執行 |
| `scripts/screenshot/shoot.sh <輸出.png> [情境]` | 用模擬的 `chrome.*` 截 popup 畫面 |
| `scripts/icon/build.sh` | 由 SVG 原稿重新產生擴充功能圖示 |

技術組合：[WXT](https://wxt.dev)、Vue 3、TypeScript、Tailwind CSS 4、Vitest。圖示用 [Lucide](https://lucide.dev)。

### 專案結構

```
src/
  core/        不依賴 Vue 的核心（Cookie 工作台）。只透過 ports.ts 存取瀏覽器
  platform/    ports 的 chrome.* 實作
  ui/          Vue 元件。只讀取工作台的狀態、呼叫它的指令
  i18n/        正體中文、英文字典
  entrypoints/ popup 入口
```

### 文件

- [`GLOSSARY.md`](GLOSSARY.md)：用語。
- [`CODING_STANDARDS.md`](CODING_STANDARDS.md)：程式碼規範與 review 標準。
- [`docs/agents/core-modules.md`](docs/agents/core-modules.md)：core 各模組的分工。
- [`docs/agents/workflow.md`](docs/agents/workflow.md)：從開工到合併的工作流程。
- [`.scratch/cookie-desk/`](.scratch/cookie-desk/)：規格（`spec.md`）與各 ticket，每張 ticket 的 Comments 記錄了實作決定和已知限制。
