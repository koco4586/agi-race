#!/usr/bin/env node
/*
 * README「玩法」那一節的一幀第一季的畫面： node tools/first-quarter.mjs
 *   tools/doc-blocks.mjs 叫的就是這一支：README.md 圖的那一行（連替代文字）、收起來的「畫面的文字」那一塊與整份的
 *   docs/first-quarter.svg 都照它畫的那一幀產，一鍵檢查快的區塊那一項比、--write 寫回；圖底下那一句手寫的數與效果
 *   由 sentenceGaps 跟同一幀對，只報不寫。單獨跑印那一幀節錄的幾行（去色碼），給人看一眼。
 *
 * 那一幀：開局「車庫裡的四個人」、難度「標準競賽」，第一季的行動選單剛畫出來、游標在第一項，80 欄 50 列。
 * 照遊戲自己的路畫：newGame 開一局、叫 loop.mjs 的 gameLoop，收它畫的第一個畫面（term.mjs 的 capBegin／capEnd，
 * 跟 --audit、--preview 一樣關掉暫停）。src/ 的模組在另開的子行程裡載入（node tools/first-quarter.mjs --frame，
 * 這一支叫自己），這一支自己的行程不載入；子行程只印一份 JSON：每一行帶色碼的字、去色碼的字、每一個字佔幾欄
 * （遊戲自己的 displayWidth 量的），與那一局開局、難度在遊戲裡的名字。欄數與列數由這一支給子行程，模擬玩家的開關不帶。
 *
 * 節錄（SECTIONS 的順序）：標題線、資金與能力那兩行、四家對手、這一季的問題、選單的前五項（游標那一項連它的說明），
 * 每一段之間空一行。每一段照字找、不照行號：儀表板多一行或少一行，找到的還是那幾行；找不到的那一段產不出來，印出是哪一段。
 *
 * 圖：每一個字照遊戲的格子定位（x ＝ 左邊界 ＋ 欄 × 一格寬），不看讀者的字型。放在程式碼區塊裡的純文字，
 * 中文在網頁的等寬字型裡不是剛好兩格寬，欄會歪；這一張圖的位置寫死在座標上。顏色照遊戲印的色碼，
 * RGB 用 Windows Terminal 預設的那一套（色碼本身不帶 RGB，配色由終端機決定）。─ ╌ █ ░ 一段連續的同一個字拉成
 * 剛好 n 格寬（textLength），字型的字寬不同也不留縫；每一行裁在自己那一列（有的字型 ░ 比行高還高）。
 * 不抽亂數、不讀時間與機器：同一棵樹在哪一台機器上產出來都逐位元相同。讀不出的色碼不猜，產不出來、印出是哪一個。
 * 替代文字（圖檔裡的標題與 README 圖那一行的是同一句）裡對手幾家、游標停在哪一項，照那一幀填。
 *
 * README 圖底下那一句是手寫的（作者讀過的字），這一支不產它：sentenceGaps 照那一句的寫法找出它寫的每一個數與引的字
 * （開局與難度的名字、你的能力、對手幾家與從幾到幾、訓練的價錢與效果、情報那一項比訓練便宜、它標的效果與後面那幾個字），
 * 跟節錄讀到的對（factsOf）。對不上的每一處回一句「寫「…」，那一幀現在是 …」，一鍵檢查照印、這一項不過。
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
const LF = String.fromCharCode(10);
const ESC = String.fromCharCode(27);
/* 那一張圖在倉庫裡的路徑（樹根起、正斜線）：tools/doc-blocks.mjs 的 FILES 與 README 圖那一行都用它 */
export const SVG_FILE = 'docs/first-quarter.svg';
const COLS = 80;
const ROWS = 50;
const MENU_ITEMS = 5;          // 選單節錄前幾項
const FRAME_TIMEOUT = 60000;   // 畫那一幀的子行程最多跑幾毫秒
/* 子行程不帶的環境變數：模擬玩家的開關與突變的記號（跟一鍵檢查的子行程同一套），欄數與列數由這一支給 */
const DROP = ['GOOD', 'REG', 'SAFE', 'TGT', 'TRACE', 'AGI_MUTATING', 'COLS', 'ROWS'];

/* ── 子行程那一半：載入 src/、畫那一幀 ── */

async function drawInChild() {
  const src = (name) => pathToFileURL(path.join(ROOT, 'src', name)).href;
  const util = await import(src('core/util.mjs'));
  const term = await import(src('core/term.mjs'));
  await import(src('registry.mjs'));
  const { COMPANY_BY_KEY, DIFFS, newGame } = await import(src('state.mjs'));
  const { gameLoop } = await import(src('loop.mjs'));
  const [origin, diff] = [COMPANY_BY_KEY.garage, DIFFS.normal];
  const state = newGame(origin, diff);
  term.setNoPause(true);
  const prev = term.capBegin();
  /* 第一季的行動選單是 gameLoop 畫的第一個畫面：畫完就停在等鍵，不送鍵、不往下走 */
  gameLoop(state).catch((err) => {
    process.stderr.write('gameLoop 丟了例外：' + String(err && err.message ? err.message : err) + LF);
    process.exitCode = 1;
  });
  const raw = term.capEnd(prev).map(String);
  const rows = raw.map((line) => {
    const plain = util.strip(line);
    return { raw: line, plain, widths: Array.from(plain).map((ch) => util.displayWidth(ch)) };
  });
  process.stdout.write(JSON.stringify({ rows, origin: origin.label, diff: diff.name }) + LF, () => process.exit());
}

/* ── 這一支那一半：開子行程、節錄、排版 ── */

function drawFrame() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !DROP.includes(key.toUpperCase())));
  const r = spawnSync(process.execPath, [SELF, '--frame'], {
    cwd: ROOT, encoding: 'utf8', timeout: FRAME_TIMEOUT, maxBuffer: 64 * 1024 * 1024,
    env: { ...env, COLS: String(COLS), ROWS: String(ROWS) },
  });
  const first = (text) => String(text || '').trim().split(LF)[0].slice(0, 120);
  if (r.error) throw new Error('畫那一幀的子行程沒跑完（' + FRAME_TIMEOUT / 1000 + ' 秒內）：' + r.error.message);
  if (r.status !== 0) throw new Error('畫那一幀的子行程 exit code ' + r.status + '：' + first(r.stderr || r.stdout));
  if (String(r.stderr || '').trim()) throw new Error('畫那一幀的時候印了東西到 stderr：「' + first(r.stderr) + '」');
  let got;
  try {
    got = JSON.parse(r.stdout);
  } catch (err) {
    throw new Error('畫那一幀的子行程印的不是那一份 JSON：「' + first(r.stdout) + '」', { cause: err });
  }
  if (!got || !Array.isArray(got.rows) || typeof got.origin !== 'string' || typeof got.diff !== 'string') {
    throw new Error('畫那一幀的子行程印的 JSON 少了 rows、origin 或 diff');
  }
  return got;
}

/* 一段找的是哪幾行：回傳那幾行在這一幀的序號；找不到或找到的不對就丟錯，印出是哪一段 */
const ITEM = /^ {2}[❯ ] {2}\S\. /;
const SECTIONS = [
  ['標題線', (plain) => one(plain, (line) => line.startsWith('── '))],
  ['資金與能力那兩行', (plain) => [...one(plain, (line) => line.startsWith('  資金 ')), ...one(plain, (line) => line.startsWith('  能力 '))]],
  ['四家對手', (plain) => {
    const at = plain.map((line, i) => (/^ {3}[★·] /.test(line) ? i : -1)).filter((i) => i >= 0);
    if (!at.length) throw new Error('一行都沒有');
    if (at[at.length - 1] - at[0] !== at.length - 1) throw new Error('不是連著的幾行（第 ' + at.map((i) => i + 1).join('、') + ' 行）');
    return at;
  }],
  ['這一季的問題', (plain) => one(plain, (line) => line.trimEnd().endsWith('：這一季，你要做什麼？'))],
  ['選單的前 ' + MENU_ITEMS + ' 項', (plain) => {
    const from = one(plain, (line) => line.includes('❯'))[0];
    if (!ITEM.test(plain[from])) throw new Error('游標那一行不是選單的一項：' + plain[from].trim());
    const at = [];
    let items = 0;
    for (let i = from; i < plain.length; i++) {
      if (ITEM.test(plain[i]) && ++items > MENU_ITEMS) break;
      at.push(i);
    }
    if (items < MENU_ITEMS) throw new Error('只找到 ' + items + ' 項');
    while (plain[at[at.length - 1]].trim() === '') at.pop();
    return at;
  }],
];
/* 恰好一行合；回傳 [序號] */
function one(plain, test) {
  const at = plain.map((line, i) => (test(line) ? i : -1)).filter((i) => i >= 0);
  if (at.length !== 1) throw new Error(at.length ? '有 ' + at.length + ' 行（第 ' + at.map((i) => i + 1).join('、') + ' 行）' : '一行都沒有');
  return at;
}

/* 顏色：遊戲印的是 SGR 色碼；RGB 是 Windows Terminal 預設那一套（Campbell） */
const PALETTE = {
  fg: '#CCCCCC', bg: '#0C0C0C',
  30: '#0C0C0C', 31: '#C50F1F', 32: '#13A10E', 33: '#C19C00', 34: '#0037DA', 35: '#881798', 36: '#3A96DD', 37: '#CCCCCC',
  90: '#767676', 91: '#E74856', 92: '#16C60C', 93: '#F9F1A5', 94: '#3B78FF', 95: '#B4009E', 96: '#61D6D6', 97: '#F2F2F2',
};
const hex = (values) => '#' + values.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
/* 256 色的第 n 色（遊戲的金色是 38;5;220） */
function color256(n) {
  if (n < 16) return PALETTE[n < 8 ? 30 + n : 82 + n];
  if (n >= 232) return hex(Array(3).fill(8 + (n - 232) * 10));
  const steps = [0, 95, 135, 175, 215, 255];
  const k = n - 16;
  return hex([Math.floor(k / 36), Math.floor(k / 6) % 6, k % 6].map((i) => steps[i]));
}

/* 一行帶色碼的字 → 每一個字 { ch, fg, bold, col, w }；col 是遊戲的欄（從 0 起），w 是它佔幾欄 */
function cellsOf(row, where) {
  const out = [];
  let fg = null;
  let bold = false;
  let i = 0;
  const raw = row.raw;
  while (i < raw.length) {
    if (raw[i] === ESC && raw[i + 1] === '[') {
      let j = i + 2;
      while (j < raw.length && raw[j] !== 'm') j++;
      const params = raw.slice(i + 2, j).split(';').map((p) => (p === '' ? 0 : Number(p)));
      for (let k = 0; k < params.length; k++) {
        const p = params[k];
        if (p === 0) { fg = null; bold = false; }
        else if (p === 1) bold = true;
        else if (p === 22) bold = false;
        else if (p === 39) fg = null;
        else if ((p >= 30 && p <= 37) || (p >= 90 && p <= 97)) fg = PALETTE[p];
        else if (p === 38 && params[k + 1] === 5 && Number.isInteger(params[k + 2])) { fg = color256(params[k + 2]); k += 2; }
        else throw new Error(where + '用了讀不出的色碼 ' + p + '（要先在 tools/first-quarter.mjs 的 cellsOf 加上它）');
      }
      i = j + 1;
      continue;
    }
    const ch = String.fromCodePoint(raw.codePointAt(i));
    out.push({ ch, fg: fg || PALETTE.fg, bold });
    i += ch.length;
  }
  if (out.map((c) => c.ch).join('') !== row.plain || out.length !== row.widths.length) {
    throw new Error(where + '解了色碼跟遊戲去色碼的字對不上');
  }
  let col = 0;
  return out.map((c, k) => {
    const cell = { ...c, col, w: row.widths[k] };
    col += row.widths[k];
    return cell;
  });
}

/* 節錄：照 SECTIONS 的順序，一段之間空一行；回傳每一行 { plain, cells } */
function excerpt(rows) {
  const plain = rows.map((row) => row.plain);
  const lines = [];
  for (const [name, find] of SECTIONS) {
    let at;
    try {
      at = find(plain);
    } catch (err) {
      throw new Error('那一幀找不到「' + name + '」：' + err.message, { cause: err });
    }
    if (lines.length) lines.push({ plain: '', cells: [] });
    for (const i of at) lines.push({ plain: plain[i], cells: cellsOf(rows[i], '那一幀第 ' + (i + 1) + ' 行') });
  }
  return lines;
}

/* ── 那一幀上讀得到的數與字 ── */

const ZH = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const PRICE = /^\$[0-9.]+[KMB]?$/;
/* 價錢的字換成百萬元的數，比便宜貴用 */
const millions = (price) => Number(price.slice(1).replace(/[KMB]$/, '')) * ({ K: 0.001, B: 1000 }[price.slice(-1)] || 1);

/*
 * 照節錄的字讀：能力那一行的數、每一家對手那一行最後的數、選單每一項的名字／價錢／效果（兩格以上的空白分欄，
 * 價錢那一欄可以沒有）與游標在哪一項。讀不到就丟錯，印出是哪一樣
 */
function factsOf(lines, setup) {
  const plain = lines.map((line) => line.plain);
  const cap = plain.map((line) => /^ {2}能力 \S+ +([0-9.]+) /.exec(line)).find(Boolean);
  if (!cap) throw new Error('那一幀的能力那一行讀不到能力的數');
  const rivals = plain.filter((line) => /^ {3}[★·] /.test(line)).map((line) => line.trim().split(/ +/).pop());
  if (!rivals.length || rivals.some((value) => !/^[0-9.]+$/.test(value))) throw new Error('那一幀的對手那幾行讀不到能力的數');
  const items = plain.filter((line) => ITEM.test(line)).map((line) => {
    const cells = line.replace(ITEM, '').trim().split(/ {2,}/);
    const price = cells.length > 1 && PRICE.test(cells[1]) ? cells[1] : null;
    return { name: cells[0], price, effect: cells.slice(price ? 2 : 1).join('  '), cursor: line.includes('❯') };
  });
  if (items.filter((item) => item.cursor).length !== 1) throw new Error('那一幀的選單讀不到游標在哪一項');
  return { origin: setup.origin, diff: setup.diff, cap: cap[1], rivals, items };
}

/* 替代文字：寫畫面上有什麼，不把畫面上的字再寫一次（字在 README 收起來的「畫面的文字」）；對手幾家、游標在哪一項照那一幀 */
function altOf(facts) {
  const at = facts.items.findIndex((item) => item.cursor);
  return '奇點競賽第一季的終端機畫面：上半是儀表板（資金、算力、人才、董事會與能力長條）和'
    + (ZH[facts.rivals.length] || facts.rivals.length) + '家對手的能力長條，下半是這一季的行動選單，游標停在第'
    + (ZH[at + 1] || at + 1) + '項「' + facts.items[at].name + '」。畫面上的字全文在下面的「畫面的文字」。';
}

/*
 * README 圖底下那一句（手寫的）跟這一幀對：回傳對不上的每一處，一處一句「寫「那一句的那一段」，那一幀現在是 …」。
 * 照那一句現在的寫法找每一段；找不到那一段也是一處（那一句改寫了，這裡跟著改）。
 * 訓練是選單前幾項裡名字帶「訓練」的那一項；情報那一項照那一句引的名字找
 */
export function sentenceGaps(sentence, facts) {
  const gaps = [];
  const find = (re, what) => {
    const m = re.exec(sentence);
    if (!m) gaps.push('找不到寫' + what + '的那一段（那一句改寫了的話，tools/first-quarter.mjs 的 sentenceGaps 跟著改）');
    return m;
  };
  const same = (m, now) => {
    if (m && m[1] !== now) gaps.push('寫「' + m[0] + '」，那一幀現在是 ' + now);
  };
  const names = facts.items.map((item) => item.name).join('、');
  same(find(/畫面是「([^」]+)」開局/, '開局'), facts.origin);
  same(find(/、「([^」]+)」難度/, '難度'), facts.diff);
  same(find(/你的能力是 ([0-9.]+)/, '你的能力'), facts.cap);
  same(find(/([一二三四五六七八九十])家對手/, '對手幾家'), ZH[facts.rivals.length] || String(facts.rivals.length));
  const order = facts.rivals.slice().sort((a, b) => Number(a) - Number(b));
  same(find(/對手從 ([0-9.]+) 到/, '對手最低的'), order[0]);
  same(find(/對手從 [0-9.]+ 到 ([0-9.]+)/, '對手最高的'), order[order.length - 1]);
  const trains = facts.items.filter((item) => item.name.includes('訓練'));
  const train = trains.length === 1 ? trains[0] : null;
  if (!train) gaps.push('那一幀選單的前幾項裡名字帶「訓練」的有 ' + trains.length + ' 項（現在是 ' + names + '），寫訓練的那幾段核不了');
  const price = find(/訓練一次要 (\$[0-9.]+[KMB]?)/, '訓練的價錢');
  const effect = find(/效果標的是「([^」]+)」/, '訓練的效果');
  if (train) {
    same(price, train.price || '沒有價錢');
    same(effect, train.effect);
  }
  const named = find(/；「([^」]+)」比訓練便宜/, '情報那一項');
  const intel = named && facts.items.find((item) => item.name === named[1]);
  if (named && !intel) gaps.push('寫「' + named[1] + '」，那一幀選單的前幾項沒有這一項（現在是 ' + names + '）');
  const cheaper = find(/」(比訓練便宜)/, '比訓練便宜');
  const head = find(/標的是「([^」]+)」，後面/, '情報那一項的效果');
  const count = find(/後面跟著([一二三四五六七八九十])個字/, '後面幾個字');
  const tail = find(/個字：([^。]+)。/, '後面那幾個字');
  if (intel) {
    if (cheaper && train && !(intel.price && train.price && millions(intel.price) < millions(train.price))) {
      gaps.push('寫「' + cheaper[0].slice(1) + '」，那一幀現在是 ' + (intel.price || '沒有價錢') + '，訓練 ' + (train.price || '沒有價錢'));
    }
    const [first, ...rest] = intel.effect.split(' · ');
    const after = rest.join(' · ');
    same(head, first);
    same(count, ZH[[...after].length] || String([...after].length));
    same(tail, after);
  }
  return gaps;
}

/* ── 圖 ── */

const FS = 14;     // 字級（px）
const CW = 8.4;    // 一格寬：0.6 em（等寬字型常見的英數字寬）
const LH = 20;     // 行高
const PX = 16;     // 左右邊界
const PY = 12;     // 上下邊界
const BASE = 15;   // 一行的頂到基線
const FONT = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', "
  + "'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', 'Noto Sans TC', monospace";
const STRETCH = new Set(['─', '╌', '█', '░']);
const num = (v) => String(Math.round(v * 100) / 100);
const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* 一行切成幾段：顏色與粗細相同的連著的字一段；STRETCH 那幾個字自成一段、只收同一個字 */
function runsOf(cells) {
  const runs = [];
  for (const c of cells) {
    const stretch = STRETCH.has(c.ch);
    const key = c.fg + '|' + c.bold + '|' + (stretch ? c.ch : '');
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.cells.push(c);
    else runs.push({ key, stretch, cells: [c] });
  }
  return runs;
}

function textOf(line, row) {
  const spans = runsOf(line.cells).map((run) => {
    const text = escapeXml(run.cells.map((c) => c.ch).join(''));
    const head = run.cells[0];
    const paint = ' fill="' + head.fg + '"' + (head.bold ? ' font-weight="bold"' : '');
    if (run.stretch) {
      const cols = run.cells.reduce((sum, c) => sum + c.w, 0);
      return '<tspan x="' + num(PX + head.col * CW) + '" textLength="' + num(cols * CW)
        + '" lengthAdjust="spacingAndGlyphs"' + paint + '>' + text + '</tspan>';
    }
    return '<tspan x="' + run.cells.map((c) => num(PX + c.col * CW)).join(' ') + '"' + paint + '>' + text + '</tspan>';
  });
  /* xml:space 寫在每一個 text 上：寫在外層的 g 上，有的瀏覽器照樣把連續的空白併掉 */
  return '<text xml:space="preserve" data-row="' + row + '" y="' + num(PY + row * LH + BASE) + '" clip-path="url(#r' + row + ')">'
    + spans.join('') + '</text>';
}

function svgOf(lines, alt) {
  const cols = Math.max(...lines.map((line) => line.cells.reduce((sum, c) => sum + c.w, 0)));
  const width = Math.ceil(PX * 2 + cols * CW);
  const height = PY * 2 + lines.length * LH;
  const filled = lines.map((line, row) => ({ line, row })).filter(({ line }) => line.cells.length);
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + num(width) + '" height="' + num(height) + '" viewBox="0 0 ' + num(width)
      + ' ' + num(height) + '" role="img" aria-labelledby="title" xml:lang="zh-Hant-TW" data-cw="' + CW + '" data-x0="' + PX + '">',
    '<title id="title">' + escapeXml(alt) + '</title>',
    '<defs>' + filled.map(({ row }) => '<clipPath id="r' + row + '"><rect x="0" y="' + num(PY + row * LH)
      + '" width="' + num(width) + '" height="' + LH + '"/></clipPath>').join('') + '</defs>',
    '<rect x="0.5" y="0.5" width="' + num(width - 1) + '" height="' + num(height - 1) + '" rx="6" fill="' + PALETTE.bg + '" stroke="#30363D"/>',
    '<g font-family="' + FONT.replace(/"/g, '&quot;') + '" font-size="' + FS + '">',
    ...filled.map(({ line, row }) => textOf(line, row)),
    '</g>',
    '</svg>',
    '',
  ].join(LF);
}

/*
 * 畫那一幀、節錄、排成圖：回傳 { text, svg, image, facts }。text 是節錄的每一行（去色碼，README 那一塊一行一行放進圍欄），
 * svg 是整份 docs/first-quarter.svg 的字，image 是 README 圖的那一行（替代文字跟圖檔裡的標題同一句），
 * facts 是那一幀上讀得到的數與字（給 sentenceGaps）。畫不出來、找不到那幾行、色碼讀不出、數讀不到，丟錯並印出是哪一樣
 */
export function firstQuarter() {
  const frame = drawFrame();
  const lines = excerpt(frame.rows);
  const facts = factsOf(lines, frame);
  const alt = altOf(facts);
  if (/[[\]]/.test(alt)) throw new Error('替代文字裡有方括號，放進 README 圖那一行會斷掉：' + alt);
  return { text: lines.map((line) => line.plain), svg: svgOf(lines, alt), image: '![' + alt + '](' + SVG_FILE + ')', facts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--frame') {
    await drawInChild();
  } else if (args.length) {
    console.log('用法：node tools/first-quarter.mjs（印那一幀節錄的幾行；一鍵檢查經 tools/doc-blocks.mjs 叫它）');
    process.exit(2);
  } else {
    try {
      console.log(firstQuarter().text.join(LF));
    } catch (err) {
      console.log('✗ ' + err.message);
      process.exitCode = 1;
    }
  }
}
