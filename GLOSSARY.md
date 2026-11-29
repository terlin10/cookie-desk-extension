# Cookie 管理擴充功能

一個 Chrome 擴充功能，讓使用者檢視、編輯、新增、刪除目前網站的 cookie。

## 語彙

### Cookie 與欄位

**Cookie 身分（Cookie identity）**:
name、domain、path、partitionKey 的組合，可以唯一識別一個 cookie。改動其中任何一項，都會產生另一個 cookie，而不是修改原本那個。
_避免_: cookie key、cookie ID

**主要欄位（Primary field）**:
清單上可以直接編輯的欄位，只有 name 和 value。
_避免_: 常用欄位、key-value

**屬性（Attribute）**:
主要欄位以外的 cookie 資訊，包括 domain、path、到期時間、HttpOnly、Secure、SameSite、hostOnly、Partitioned 與 size。在清單上以 tag 呈現，展開後才能編輯。
_避免_: tag、metadata、進階欄位

**未儲存修改（Pending edit）**:
已在介面上改動、還沒寫回瀏覽器的 cookie 內容。
_避免_: 草稿、dirty state

**網站變更（Site change）**:
popup 開著、某筆 cookie 有未儲存修改時，網站更新或刪除了這筆 cookie。畫面上的修改保留，並標示「網站已更新」或「網站已刪除」。儲存會用使用者的版本覆蓋或重新建立；捨棄則回到瀏覽器的現況。
_避免_: 衝突、conflict

### 範圍

**目前頁面（Current page）**:
目前分頁的 URL 實際會送出的 cookie 集合，包含上層網域的 cookie。這是預設的範圍。
_避免_: 目前分頁、this tab

**整個網站（Whole site）**:
目前分頁所屬 eTLD+1 底下，所有子網域的 cookie 集合。eTLD+1 依 Public Suffix List 判斷，包含 `github.io` 這類私有後綴（和 Chrome 的 site 定義一致）；IP 與 `localhost` 沒有 eTLD+1，以 hostname 本身為準。
_避免_: 整個網域、all domains

**範圍（Scope）**:
清單目前顯示的 cookie 集合，可以是目前頁面或整個網站。兩種範圍都另外包含目前頂層網站分區內所有網域的 Partitioned cookie（含第三方嵌入內容寫入的）。刪除全部與搜尋取代都只作用在範圍內。
_避免_: 檢視模式

### 操作

**搜尋取代（Search & replace）**:
把所有符合搜尋條件的 cookie 的 value，整個換成同一個新值，並一次寫回瀏覽器。只作用在 value，不是只換掉 value 中符合的片段。
_避免_: 批次編輯、全部取代、部分取代

**復原（Undo）**:
把上一個會寫入的操作（編輯、刪除、刪除全部、搜尋取代、新增）造成的變更還原。
_避免_: 還原、rollback

**值解碼（Value decoding）**:
偵測 value 的編碼格式（JWT、URL encode、Base64、JSON），並顯示解碼後的內容。
_避免_: value 預覽、parse
