#!/bin/sh
#
# 奇點競賽 · Linux / macOS 啟動器
#
#   ./play.sh              開始玩
#   ./play.sh --ascii      ASCII 相容模式（框線變成純 ASCII）
#   ./play.sh --sim 200    自動模擬
#
# 後面接的參數會原樣傳給 agi-race.mjs，所以 --audit / --preview /
# --rows 40 / --cols 100 這些也都能用。
#
# Windows 請改用同目錄的「玩遊戲.cmd」。
#
set -u

NEED_MAJOR=24            # 跟 package.json 的 engines 同一條線，也是 CI 測的最低版本

# ── 找到這個腳本自己在哪（跟著符號連結走），不要依賴 cwd ──
# 有人會把它 ln -s 到 ~/bin 底下，那時候 $0 的 dirname 是連結的位置，不是專案。
#
# 這一段刻意不用 ${BASH_SOURCE[0]} —— 那是 bash 專用的陣列語法，
# 有人 `sh play.sh` 的時候 dash 會直接印 Bad substitution。整支腳本是 POSIX sh。
src=$0
while [ -L "$src" ]; do
  dir=$(cd -P "$(dirname "$src")" && pwd)
  src=$(readlink "$src")
  case "$src" in
    /*) ;;
    *) src="$dir/$src" ;;
  esac
done
DIR=$(cd -P "$(dirname "$src")" && pwd)

if [ ! -f "$DIR/agi-race.mjs" ]; then
  echo "找不到 agi-race.mjs（找的位置：$DIR）。" >&2
  echo "這個腳本要跟 agi-race.mjs 放在同一個資料夾。" >&2
  exit 1
fi

# ── Node 在不在 ──
if ! command -v node >/dev/null 2>&1; then
  cat >&2 <<EOF
找不到 node。這個遊戲需要 Node.js $NEED_MAJOR 以上（零相依套件，只要有 node 就能跑）。
把你的系統的那一行貼進終端機：

  Linux / WSL2
    curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.8/install.sh | bash && \. "\$HOME/.nvm/nvm.sh" && nvm install $NEED_MAJOR

  macOS
    touch ~/.zshrc && curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.8/install.sh | bash && \. "\$HOME/.nvm/nvm.sh" && nvm install $NEED_MAJOR

裝好之後再跑一次 ./play.sh
EOF
  exit 127
fi

# ── 版本夠不夠 ──
ver=$(node -p 'process.versions.node' 2>/dev/null)
major=${ver%%.*}
case "$major" in
  ''|*[!0-9]*)
    echo "讀不出 node 版本（node -v 給的是「$(node -v 2>&1)」），還是照跑看看。" >&2
    ;;
  *)
    if [ "$major" -lt "$NEED_MAJOR" ]; then
      echo "node 版本是 $ver，這個遊戲需要 $NEED_MAJOR 以上。" >&2
      echo "更舊的版本沒有測過。" >&2
      exit 1
    fi
    ;;
esac

# ── 終端是不是 UTF-8 ──
# 遊戲整份是繁體中文。locale 不是 UTF-8 的話畫面會變成一堆問號，
# 而那看起來像遊戲壞了，其實是終端。這裡只提醒，不強行改 —— 改了可能更糟。
loc="${LC_ALL:-${LC_CTYPE:-${LANG:-}}}"
case "$loc" in
  *UTF-8*|*utf8*|*UTF8*|*utf-8*) ;;
  *)
    echo "提醒：目前的 locale 是「${loc:-（沒有設定）}」，不是 UTF-8。" >&2
    echo "      畫面上的中文可能會變成問號。試試 export LANG=C.UTF-8 再跑。" >&2
    echo "" >&2
    ;;
esac

exec node "$DIR/agi-race.mjs" "$@"
