# Coding standards

Review 時逐條檢查。可以寫成固定規則的已經交給 `pnpm check`（typecheck、測試、`scripts/check-design-tokens.sh`），這裡只列需要判斷的規則。

## 核心與介面

- **UI 只讀 state、呼叫指令**：篩選、計數、依範圍或狀態選擇資料這類判斷，都由 `src/core/` 算好，放進 `WorkbenchState`。元件裡只保留純顯示用的對照，例如狀態對應到哪個 i18n key。
- **瀏覽器只經由 port 存取**：核心只透過 `src/core/ports.ts` 的介面接觸 `chrome.*`，正式實作放在 `src/platform/`，假實作放在 `src/core/testing/`。
- **用語**：識別字、註解、介面文案都用 `GLOSSARY.md` 的詞，避開它列在「避免」的說法。

## 測試

- **只在工作台的公開 API 上測**：透過 `src/core/testing/harness.ts` 建立工作台，斷言假 store 的最終狀態和 `getState()` 的輸出。
- **斷言行為，不斷言過程**：預期值寫成具體的字面值，不要用和實作相同的算法重算一次。

## 介面

- **按鈕看得出是按鈕**：每個按鈕平常就要有外框或底色，不能只靠 hover 才看得出來。
- **圖示或文字**：意圖一看就懂時只放圖示，並加 `title` 與 `aria-label`；看不懂時放圖示加文字。
- **破壞性操作**：影響不只一筆的操作要有文字標示，並經過確認視窗。
- **顏色只用 design token**：只用 `src/assets/main.css` 定義的 token。`check:tokens` 抓得到寫死的色值，抓不到語意用錯的 token，例如把 `danger` 用在非破壞性的按鈕上。

## 文字

- 註解與介面文案用正體中文；識別字維持英文。
- zh-TW 與 en 兩份字典同時更新（key 由型別強制一致，複數規則要人工確認）。
