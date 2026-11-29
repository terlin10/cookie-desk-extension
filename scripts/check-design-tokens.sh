#!/usr/bin/env bash
# 介面顏色只能用 src/assets/main.css 定義的 design token（bg-accent、text-fg-muted 等）。
# 找出 Tailwind 內建調色盤 class、任意色值 class，以及寫死的 hex／rgb／hsl 色碼。
set -euo pipefail
cd "$(dirname "$0")/.."

palette='slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white'
utility='bg|text|border|ring|outline|fill|stroke|from|via|to|divide|shadow|decoration|placeholder|caret|accent'
patterns=(
  "\\b(${utility})-(${palette})(-[0-9]{2,3})?\\b"
  "\\b(${utility})-\\[(#|rgb|hsl|oklch|color)"
  "#[0-9a-fA-F]{3}([0-9a-fA-F]{3}([0-9a-fA-F]{2})?)?\\b['\";) ]"
  "\\b(rgba?|hsla?|oklch)\\("
)

status=0
for p in "${patterns[@]}"; do
  if /usr/bin/grep -rnE --include='*.vue' --include='*.ts' "$p" src/ui; then status=1; fi
done
if [ "$status" -ne 0 ]; then
  echo '上面的顏色沒有使用 design token：改用 src/assets/main.css 定義的 token。' >&2
fi

# 深色 token 寫了兩次（跟隨系統、手動選擇），兩段內容必須相同。
dark_tokens() {
  /usr/bin/awk -v start="$1" '
    index($0, start) == 1 || index($0, "  " start) == 1 { on = 1; next }
    on && /^ *}/ { exit }
    on { gsub(/^ +/, ""); print }
  ' src/assets/main.css
}
system_dark="$(dark_tokens ":root:not([data-theme='light']) {")"
manual_dark="$(dark_tokens ":root[data-theme='dark'] {")"
if [ -z "$system_dark" ] || [ "$system_dark" != "$manual_dark" ]; then
  echo 'src/assets/main.css 的兩段深色 token（prefers-color-scheme 與 data-theme=dark）內容不一致。' >&2
  diff <(echo "$system_dark") <(echo "$manual_dark") >&2 || true
  status=1
fi
exit "$status"
