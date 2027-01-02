/* ═══════════ 基礎工具 ═══════════
 * 全專案的地基：色碼表 C、夾值與亂數、全形寬度 displayWidth 與折行 wrap、
 * 折好再縮排上色的 wrapRows 與照它畫一頁內文、考據行的 bodyRows／refRows、
 * 金額 usd／usdUp／usdDown、版面寬度 screenW 與 syncW()。被四十幾個模組 import。
 *
 * 兩條硬規則：這個檔案的 import 數必須維持 0；
 * screenW 是 export let 的 live binding，只能讀 U.screenW，不可以解構。
 * ARGV / AUTO / SIM_N / SIM_DIFF / SIM_SEED 是載入那一刻就凍結的常數。
 */
/** ESC 控制字元（U+001B）：串色碼、超連結與游標指令時放在最前面，fit() 與 wrap() 也用它找字串裡的色碼。 */
export const ESC = String.fromCharCode(27);   // 所有 ANSI escape 的開頭
/** 指令列上 node 與腳本路徑後面的參數；--sim、--audit、--ascii 這些旗標都從這裡查。 */
export const ARGV = process.argv.slice(2);
/**
 * 無人值守：指令列有 --sim 就是 true。這時候不畫畫面、不等按鍵，選單由 select() 挑一項。
 * 測試要先呼叫 enableAuto()，再用 await import() 載入 src/。
 */
export const AUTO = ARGV.includes('--sim');
/** --sim 要跑幾場：--sim 後面的數字，小於 1 當 1，後面什麼都沒接也是 1。沒有 --sim 就是 0。 */
export const SIM_N = AUTO ? Math.max(1, parseInt(ARGV[ARGV.indexOf('--sim') + 1] || '1', 10)) : 0;
/**
 * --sim 要跑哪一個難度的原始字串。'all' 是四個都跑，不給就是標準。
 * 這裡只讀字串不查表 —— DIFFS 放在 state.mjs，而這個檔案的 import 數要維持 0。
 * 跟 AUTO / SIM_N 一樣，是載入那一刻就凍結的常數。
 */
export const SIM_DIFF = (() => { const i = ARGV.indexOf('--diff'); return i >= 0 ? String(ARGV[i + 1] || '') : ''; })();
/**
 * --sim 的起始種子。第 i 場跑的是 SIM_SEED + i，所以不給 --seed 的時候，
 * `--sim 300` 跑的就是 playBatch(300, 1) 那一批 —— 平衡回歸測試與 --sim
 * 量的是同一批場次，不是兩批長得很像的場次。
 * 跟 AUTO / SIM_N 一樣，是載入那一刻就凍結的常數。
 */
export const SIM_SEED = (() => {
  const i = ARGV.indexOf('--seed');
  const seed = i >= 0 ? parseInt(ARGV[i + 1], 10) : NaN;
  return Number.isFinite(seed) ? seed : 1;
})();

/**
 * 色碼表：鍵是顏色、bold 或 reset，值是 ANSI 控制碼。上色把色碼接在字前面，字後面接 C.reset 還原。
 * 同一個顏色小寫開頭是標準色、大寫開頭是亮色（red 與 Red）；C.gold 在表的下面另外加。
 */
export const C = {
  reset: '\x1b[0m', bold: '\x1b[1m',
  red: '\x1b[31m', grn: '\x1b[32m', yel: '\x1b[33m', blu: '\x1b[34m',
  mag: '\x1b[35m', cyn: '\x1b[36m', gray: '\x1b[90m',
  Red: '\x1b[91m', Grn: '\x1b[92m', Yel: '\x1b[93m', Blu: '\x1b[94m',
  Mag: '\x1b[95m', Cyn: '\x1b[96m', Wht: '\x1b[97m',
};

C.gold = String.fromCharCode(27) + '[38;5;220m';
/** 把 value 夾在 low 與 high 之間：比 low 小回傳 low，比 high 大回傳 high。 */
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * ── 親和度用的兩個小工具（傳奇人物的 want 在用）──
 * ramp(value, lo, hi, weight)：value 從 lo 走到 hi，貢獻從 0 線性走到 weight。value 在範圍外就夾住。
 * aff(...)：把幾份貢獻加起來，夾在 0 ~ 1.6。
 *   上限給到 1.6 是因為「你做的事剛好就是他一輩子在做的事」應該比「符合」更強；
 *   下限夾在 0 是為了讓負分（例如掩蓋）可以抵銷，但不會變成負權重。
 */
export const ramp = (value, lo, hi, weight) => clamp((value - lo) / (hi - lo || 1), 0, 1) * weight;
/** 把幾份 ramp() 的回傳值加起來，最低 0、最高 1.6。傳奇的 want 回傳這個數，數越大，那一位越可能來。 */
export const aff = (...parts) => clamp(parts.reduce((total, part) => total + part, 0), 0, 1.6);
/*
 * ═══ 亂數：全遊戲唯一的出口 ═══
 *
 * 平常就是 Math.random。留這一層插座是為了測試 ——
 * 平衡是這個專案唯一沒辦法用單元測試檢查的東西（它是一整場遊戲的湧現結果），
 * 而要把它變成可以斷言的回歸測試，前提是同一顆種子跑出同一場遊戲。
 *
 * sfc32：四個 32 位元狀態字，週期夠長、分布夠好，十行寫得完，維持零相依。
 * 匯出的是 rand() 這個間接層，不是 _rand 本身：seedRng() 會把 _rand 換掉，
 * 把 rand 存成別的名字、或當參數傳下去的地方，叫到的也是換過的那一支。
 */
let _rand = Math.random;
/** 0 以上、不到 1 的亂數。遊戲裡抽亂數全部經過這一支；seedRng() 定了種子之後，每次重跑抽到的順序都一樣。 */
export const rand = () => _rand();
/** 定亂數的種子：之後 rand() 依序抽到哪些數只由 seed 決定，同一個 seed 跑出同一場遊戲。用 unseedRng() 取消。 */
export function seedRng(seed) {
  let first = 0x9e3779b9, second = seed >>> 0, third = 0x6d2b79f5, counter = 1;
  _rand = () => {
    first |= 0; second |= 0; third |= 0; counter |= 0;
    const mixed = (((first + second) | 0) + counter) | 0;
    counter = (counter + 1) | 0;
    first = second ^ (second >>> 9);
    second = (third + (third << 3)) | 0;
    third = (third << 21) | (third >>> 11);
    third = (third + mixed) | 0;
    return (mixed >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) _rand();   // 暖機：讓種子的低位也擴散開
}
/** 把亂數換回 Math.random。測試、--audit 與 --preview 用 seedRng() 定過種子，做完那一段就呼叫。 */
export const unseedRng = () => { _rand = Math.random; };

/** 抽一個小數，low 以上、不到 high，每一個值的機會一樣。 */
export const randFloat = (low, high) => low + rand() * (high - low);
/** 抽一個整數，low 與 high 都抽得到，每一個的機會一樣。low 與 high 要傳整數。 */
export const randInt = (low, high) => Math.floor(randFloat(low, high + 1));
/** 從 list 隨機抽一個，每一個的機會一樣；list 是空的就回傳 undefined。 */
export const pick = (list) => list[Math.floor(rand() * list.length)];
/** 一份清單裡 field 那一欄最大的那一筆；一樣大取排在前面的，空的清單回傳 null。 */
export const maxBy = (list, field) =>
  list.reduce((top, one) => (one[field] > top[field] ? one : top), list[0] ?? null);
/** 有 odds 的機率回傳 true，例如 0.3 是三成。odds 是 0 或 1 也會用掉一個亂數。 */
export const chance = (odds) => rand() < odds;
/** 四捨五入到整數，回傳的是數字。 */
export const round0 = (value) => Math.round(value);
/** 四捨五入到小數一位，回傳的是數字，所以 5.0 印出來是「5」。 */
export const round1 = (value) => Math.round(value * 10) / 10;
/**
 * 金額顯示。內部一律以「百萬美元」為單位，只在輸出的時候換算 ——
 * 因為前沿實驗室的帳從幾千萬一路跑到幾千億，同一個單位讀不下去。
 *   740      → $740M
 *   2800     → $2.8B
 *   145000   → $145B
 *   1200000  → $1.20T
 */
export const usd = (value) => {
  const sgn = value < 0 ? '-' : '';
  const size = Math.abs(value);
  /* 換單位的邊界照四捨五入之後判：999.5 印 $1.0B 不是 $1000M，999,500 印 $1.00T 不是 $1000B */
  if (size >= 999500) return sgn + '$' + (size / 1e6).toFixed(size >= 1e7 ? 0 : 2) + 'T';
  if (size >= 999.5) return sgn + '$' + (size / 1000).toFixed(size >= 1e4 ? 0 : 1) + 'B';
  return sgn + '$' + Math.round(size) + 'M';
};
/* usd() 顯示的最後一位，以百萬計：$NM 是 1、$N.NB 是 100、$NB 是 1000、$N.NNT 是 1e4、$NT 是 1e6 */
const usdStep = (size) => (size < 1000 ? 1 : size < 1e4 ? 100 : size < 1e6 ? 1000 : size < 1e7 ? 1e4 : 1e6);
/** 需要額的金額：在 usd() 顯示的那一位無條件進位（182.84 → $183M、1234 → $1.3B），印出來的不會比要的少 */
export const usdUp = (need) => usd(Math.ceil(need / usdStep(need)) * usdStep(need));
/** 玩家手上的錢：在 usd() 顯示的那一位無條件捨去（182.84 → $182M），負數是 '-' 接 usdUp；付不起時一定跟 usdUp(需要額) 不同 */
export const usdDown = (have) => (have < 0 ? '-' + usdUp(-have)
  : usd(Math.floor(have / usdStep(have)) * usdStep(have)));

/* 全形字寬計算，讓框線對得齊 */
/**
 * 去掉控制序列，只留看得見的字。量寬度全靠它。
 *   \x1b[...m         顏色（SGR）
 *   \x1b]8;;URL\x07   超連結（OSC 8）—— 不刪掉的話 displayWidth() 會把整條網址算進寬度，
 *                     --audit 會報一堆假的超寬行。
 */
export const strip = (text) => String(text)
  .replace(/\x1b\]8;;[^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
  .replace(/\x1b\[[0-9;]*m/g, '');
/** 一段字在終端上佔幾欄：中日韓的字、全形符號與 U+1F300～U+1FAFF 的 emoji 算 2 欄，其餘 1 欄，色碼與超連結不算。 */
export function displayWidth(text) {
  let width = 0;
  for (const ch of strip(text)) {
    const codePoint = ch.codePointAt(0);
    const wide =
      (codePoint >= 0x1100 && codePoint <= 0x115f) || codePoint === 0x2329 || codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) || (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe19) || (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
      (codePoint >= 0xff00 && codePoint <= 0xff60) || (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x1f300 && codePoint <= 0x1faff);
    width += wide ? 2 : 1;
  }
  return width;
}
/** 字的右邊補空白到 width 欄（照 displayWidth 量）。本來就比 width 寬的原樣回傳，不會截短。 */
export const pad = (text, width) => text + ' '.repeat(Math.max(0, width - displayWidth(text)));
/** 依顯示寬度截斷，超出時補上省略號。會完整跳過 ANSI 色碼序列 */
export function fit(str, width) {
  const text = String(str ?? '');
  if (displayWidth(text) <= width) return text;
  let built = '', used = 0, i = 0;
  while (i < text.length) {
    if (text[i] === ESC) {
      let j = i + 1;
      while (j < text.length && !/[A-Za-z]/.test(text[j])) j++;
      built += text.slice(i, j + 1); i = j + 1; continue;
    }
    const cp = text.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    const cw = displayWidth(ch);
    if (used + cw > width - 1) break;
    built += ch; used += cw; i += ch.length;
  }
  return built + '…' + C.reset;
}
/** 選單上選項名字那一欄有幾欄寬：版面寬度減 38，最少 12、最多 24。 */
export const labelWidth = () => Math.max(12, Math.min(24, screenW - 38));
/** 字的左邊補空白到 width 欄，字靠右對齊；其餘跟 pad() 一樣。 */
export const padL = (text, width) => ' '.repeat(Math.max(0, width - displayWidth(text))) + text;

const colsArg = (() => { const i = ARGV.indexOf('--cols'); return i >= 0 ? +ARGV[i + 1] : 0; })();
const termCols = () => (colsArg || +process.env.COLS || process.stdout.columns || 80);
/** 版面現在的寬度（欄），44～96，由 syncW() 重算。每次都直接讀 screenW；先存進自己的常數，讀到的會是舊的寬度。 */
export let screenW = 74;
/** 長條圖有幾格：版面 72 欄以上是 22，62 欄以上是 16，其餘是 11。 */
export const barWidth = () => (screenW >= 72 ? 22 : screenW >= 62 ? 16 : 11);   // 長條圖也要跟著終端縮
/** 對手與曙光計畫那幾列的短長條圖有幾格：版面 72 欄以上是 12，62 欄以上是 9，其餘是 6。 */
export const shortBarWidth = () => (screenW >= 72 ? 12 : screenW >= 62 ? 9 : 6);
/** 照終端現在的寬度重算 screenW：終端寬度減 2，最少 44、最多 96。每一頁組畫面之前呼叫一次，玩家拉過視窗，版面才會跟著變。 */
export function syncW() {
  const usableWidth = termCols() - 2;
  screenW = usableWidth < 44 ? 44 : usableWidth > 96 ? 96 : usableWidth;
}
const rowsArg = (() => { const i = ARGV.indexOf('--rows'); return i >= 0 ? +ARGV[i + 1] : 0; })();
/** 終端有幾列：依序讀 --rows、環境變數 ROWS、終端回報的列數，都沒有就回傳 30。 */
export const termRows = () => (rowsArg || +process.env.ROWS || process.stdout.rows || 30);
/** 終端不到 42 列就回傳 true；儀表板在這種終端把對手清單壓成一行。 */
export const isShortTerminal = () => termRows() < 42;
/** 長條圖，一共 len 格：填滿幾格照 value 佔 max 的比例四捨五入，填滿的格用 color、其餘灰色。回傳帶色碼的字串。 */
export function bar(value, max, len, color) {
  const f = clamp(Math.round((value / max) * len), 0, len);
  return color + '█'.repeat(f) + C.gray + '░'.repeat(len - f) + C.reset;
}
/** 跟版面同寬的橫線，回傳帶色碼的字串。ch 是重複的那個字元，要佔 1 欄。 */
export function rule(ch = '─', color = C.gray) { return color + ch.repeat(screenW) + C.reset; }
/** 左邊嵌著標題的橫線，跟版面同寬；color 只上在線上，標題是粗體。標題太長時不會截短，整行會超過版面。 */
export function titleRule(text, color = C.gray) {
  const padded = ' ' + text + ' ';
  const left = 2;
  const right = Math.max(0, screenW - left - displayWidth(padded));
  return color + '─'.repeat(left) + C.reset + C.bold + padded + C.reset + color + '─'.repeat(right) + C.reset;
}

/* 中日文逐字斷行，但不把英文單字或數字從中間切開 */
/**
 * 中日文逐字斷行，但：
 *   1. 不把英文單字或數字從中間切開
 *   2. 不讓收尾標點（」』）。，等）掉到下一行開頭 —— 中日文的禁則處理：往前多斷一個字；
 *      退到的那個字也是收尾標點（「）、」「」。」連著兩個）就一直退到不是為止；
 *      最後退到的字是英數的話，連它所在的那一整段英數一起退到下一行（「最好的 AI。」不折成「A｜I。」）
 *   3. 只清掉半形空白，保留全形空白（那是刻意的縮排）
 * 1 與 2 退整段英數都有同一個上限：那一段寬過 0.45 行寬就不退，照舊在行尾切開。
 */
export const NO_LINE_START = '」』）〉》］｝、。，．・：；？！ー—…';
function wrapPlain(text, width) {
  const chars = Array.from(String(text));
  const lines = [];
  let cur = '';
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k];
    if (displayWidth(cur + ch) > width) {
      let br = cur.length;
      if (/[A-Za-z0-9]/.test(ch)) {
        const matched = cur.match(/[A-Za-z0-9._:/-]+$/);
        if (matched && displayWidth(matched[0]) < width * 0.45) br = cur.length - matched[0].length;
      } else if (NO_LINE_START.indexOf(ch) >= 0) {
        br = Math.max(1, cur.length - 1);   // 標點不落在行首：往前多斷一個字
        /* 退到的字自己也是收尾標點，例「）、」連著，就再往前退 */
        while (br > 1 && NO_LINE_START.indexOf(cur[br]) >= 0) br--;
        /* 退的那個字在英數裡：整段一起退 */
        const tail = cur.slice(0, br + 1).match(/[A-Za-z0-9._:/-]+$/);
        if (tail && displayWidth(tail[0]) < width * 0.45 && br + 1 > tail[0].length) br = br + 1 - tail[0].length;
      }
      lines.push(cur.slice(0, br).replace(/ +$/, ''));
      cur = cur.slice(br).replace(/^ +/, '');
    }
    if (cur !== '' || ch !== ' ') cur += ch;
  }
  if (cur.trim()) lines.push(cur);
  return lines.length ? lines : [''];
}

/*
 * 自帶色碼的內容也走這裡。
 *
 * 上面那個迴圈是 displayWidth(cur + ch) 逐字量寬度的，而 displayWidth() 只比對得到**完整的** SGR
 * 序列：斷點落在色碼中間的時候，那半截 ESC[9 會被當成四欄可見寬度，序列就被
 * 切成兩行（行尾留半截控制碼，下一行的開頭被終端當成參數、沒有印出來，或是把 0m 當文字
 * 印出來）。就算沒切中，還沒關掉的顏色也不會帶到下一行。
 *
 * 所以先把色碼抽出來、對純文字斷行（禁則處理與不切英文單字本來就該對著看得見的
 * 字算），再按位置插回去，每一行行首補上「上一行還生效的」那些碼。
 *
 * 純文字（全遊戲的敘事段落都是，顏色一律加在行前綴上）連第一個 indexOf 都過不了，
 * 直接走 wrapPlain。
 */
const SGR = /\x1b\[[0-9;]*m/g;

/**
 * 把一段字折成每行最多 width 欄，回傳每一行。折行的規則寫在 NO_LINE_START 上面那一段。
 * 字裡帶色碼的時候，每一行開頭補上還在生效的顏色，結尾接 C.reset。
 */
export function wrap(text, width) {
  const src = String(text);
  if (src.indexOf(ESC) < 0) return wrapPlain(src, width);

  const codes = [];                 // { at: 純文字裡的第幾個字, seq: 色碼 }
  let plain = '', last = 0;
  for (const matched of src.matchAll(SGR)) {
    plain += src.slice(last, matched.index);
    codes.push({ at: Array.from(plain).length, seq: matched[0] });
    last = matched.index + matched[0].length;
  }
  plain += src.slice(last);
  if (!codes.length) return wrapPlain(plain, width);

  const chars = Array.from(plain);
  const lines = [];
  let pos = 0, active = '';
  for (const line of wrapPlain(plain, width)) {
    let row = active;
    const tint = () => {
      for (const code of codes) {
        if (code.at !== pos) continue;
        active = code.seq === C.reset ? '' : active + code.seq;
        row += code.seq;
      }
    };
    for (const ch of Array.from(line)) {
      /* wrapPlain 會丟掉斷行處的半形空白 —— 跳過去，不然色碼的位置會整串錯開 */
      while (pos < chars.length && chars[pos] === ' ' && ch !== ' ') { tint(); pos++; }
      tint();
      row += ch; pos++;
    }
    lines.push(row + C.reset);
  }
  return lines;
}

/** 一段字照 width 折行，回傳折好的每一行：行首接 lead；給了 tint，字上那個顏色、行尾還原。 */
export const wrapRows = (text, width, lead, tint) =>
  wrap(text, width).map((row) => lead + (tint === undefined ? row : tint + row + C.reset));
/** 一頁的內文：paras 是一段一段的陣列，每一段照版面寬度折行、縮排三格，回傳每一行。tint 同 wrapRows。 */
export const bodyRows = (paras, tint) => paras.flatMap((para) => wrapRows(para, screenW - 6, '   ', tint));
/** 一頁的考據行：出處前面接「考據」，照版面寬度折行、縮排三格、灰字，回傳每一行。 */
export const refRows = (ref) => wrapRows('考據　' + ref, screenW - 8, '   ', C.gray);
