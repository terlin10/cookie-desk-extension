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
exit "$status"
