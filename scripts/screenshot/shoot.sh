#!/usr/bin/env bash
# 截一張 popup 的畫面：build 後注入 mock.js，以 headless Edge 截圖（這台機器沒有 Chrome）。
#
# 用法：scripts/screenshot/shoot.sh <輸出.png> [情境] [--dark] [--en]
#   情境   mock.js 的 SCENARIOS 之一（site、site-attr、sync、jwt、b64、none），省略時是剛打開的清單
#   --dark 深色模式（把 prefers-color-scheme:dark 的規則改成一律套用）
#   --en   英文介面（改寫 navigator.language）
# 環境變數：EDGE 可指定瀏覽器執行檔；SKIP_BUILD=1 沿用現有的 dist。
set -euo pipefail

usage() {
  sed -n '4,8p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

out=''
scenario=''
dark=0
en=0
for arg in "$@"; do
  case "$arg" in
    --dark) dark=1 ;;
    --en) en=1 ;;
    -h | --help) usage ;;
    -*) echo "未知的選項：$arg" >&2; usage ;;
    *)
      if [ -z "$out" ]; then out="$arg"
      elif [ -z "$scenario" ]; then scenario="$arg"
      else usage
      fi
      ;;
  esac
done
[ -n "$out" ] || usage

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
edge="${EDGE:-/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge}"
[ -x "$edge" ] || { echo "找不到 Edge：${edge}（可用 EDGE 環境變數指定）" >&2; exit 1; }

if [ -n "$scenario" ] && ! grep -qE "^    '?${scenario}'?: " "$here/mock.js"; then
  echo "未知的情境：${scenario}（見 mock.js 的 SCENARIOS）" >&2
  exit 2
fi

case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
mkdir -p "$(dirname "$out")"

if [ "${SKIP_BUILD:-0}" != 1 ]; then
  if ! log="$(cd "$root" && pnpm build 2>&1)"; then
    echo "$log" >&2
    exit 1
  fi
fi
dist="$root/dist/chrome-mv3"
[ -f "$dist/popup.html" ] || { echo "沒有 $dist/popup.html，先執行 pnpm build" >&2; exit 1; }

work="$(mktemp -d)"
server_pid=''
cleanup() {
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

cp -R "$dist/." "$work/site"
cp "$here/mock.js" "$work/site/mock.js"

inject='<script src="mock.js"></script><style>*{transition:none!important}</style>'
if [ "$en" = 1 ]; then
  inject="<script>Object.defineProperty(navigator,'language',{get:()=>'en-US'})</script>$inject"
fi
python3 - "$work/site/popup.html" "$inject" <<'PY'
import pathlib, sys
page, inject = pathlib.Path(sys.argv[1]), sys.argv[2]
html = page.read_text()
if '<head>' not in html:
    sys.exit('popup.html 裡找不到 <head>')
page.write_text(html.replace('<head>', '<head>' + inject, 1))
PY

if [ "$dark" = 1 ]; then
  find "$work/site" -name '*.css' -exec sed -i '' 's/@media (prefers-color-scheme:dark)/@media all/g' {} +
fi

port="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')"
python3 -m http.server "$port" --bind 127.0.0.1 --directory "$work/site" >/dev/null 2>&1 &
server_pid=$!
for _ in $(seq 50); do
  curl -sf "http://127.0.0.1:$port/popup.html" >/dev/null && break
  sleep 0.1
done

url="http://127.0.0.1:$port/popup.html${scenario:+#$scenario}"
"$edge" --headless=new --user-data-dir="$work/profile" --window-size=480,600 \
  --virtual-time-budget=3000 --screenshot="$out" "$url" >/dev/null 2>&1

[ -s "$out" ] || { echo "截圖失敗：$out" >&2; exit 1; }
echo "$out"
