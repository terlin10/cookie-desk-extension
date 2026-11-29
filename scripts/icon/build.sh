#!/usr/bin/env bash
# 由 SVG 原稿產生擴充功能圖示：public/icon/{16,32,48,128}.png（WXT 會自動寫進 manifest）。
# 用 headless Edge 以 1 倍解析度、透明背景渲染（這台機器沒有 Chrome）。
#   icon-small.svg → 16、32、48（工具列、擴充功能頁，滿版）
#   icon.svg       → 128（Chrome Web Store、安裝畫面，四周留 16px 透明邊）
# 改了原稿就重新執行本腳本，並 commit 產生的 PNG。環境變數 EDGE 可指定瀏覽器執行檔。
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
out="$root/public/icon"
edge="${EDGE:-/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge}"
[ -x "$edge" ] || { echo "找不到 Edge：${edge}（可用 EDGE 環境變數指定）" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"

render() {
  local svg="$1" size="$2"
  # 外層 HTML 只負責把 SVG 放成 size×size、背景透明
  printf '<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:%spx;height:%spx}</style><img src="%s">' \
    "$size" "$size" "$here/$svg" >"$work/$size.html"
  "$edge" --headless=new --user-data-dir="$work/profile" --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --window-size="$size,$size" \
    --screenshot="$out/$size.png" "file://$work/$size.html" >/dev/null 2>&1
  [ -s "$out/$size.png" ] || { echo "產生失敗：$out/$size.png" >&2; exit 1; }
  echo "$out/$size.png"
}

for size in 16 32 48; do render icon-small.svg "$size"; done
render icon.svg 128
