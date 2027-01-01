#!/usr/bin/env node
/*
 * 一鍵檢查： node tools/check.mjs [--fast] [--write]
 *   npm run check 跑的就是它；快的那一組是 npm run check -- --fast，寫回文件裡的區塊加 --write。
 *
 * 改完跑這一支，就知道每一道把關過沒過；.github/workflows/ci.yml 跑的也是這一支，本機與設定檔是同一套。
 * 每一項各判各的、全部跑完才結束：有一項沒過，exit code 是 1，沒過的那一項把輸出印在它底下，
 * 最後一行列出是哪幾項。不帶旗標是完整的那一次；--fast 只跑快的那一組，改到一半先看一眼。
 * --write 是同一套流程把「比」換成「寫」：兩個區塊的項照樹把文件裡的區塊整段換掉，其餘各項照跑照判；
 * 可以跟 --fast 一起帶（那時候只換快的區塊）。
 *
 *   組  項                  檢查什麼
 *   快  換行                .cmd 與 .bat 每一行是 CRLF，其餘的檔一個 CR 都沒有（.gitattributes 的規矩）；
 *                           有 .git 的樹掃 git ls-files 印的檔，沒有 .git 的照 .gitignore 判
 *   快  快的區塊與衝突記號  tools/doc-blocks.mjs：文件裡產的快的區塊跟樹一致、記號成對、沒有合併衝突的記號
 *   快  畫面                agi-race.mjs --audit --cols 98 印的判定：超寬的行 0、各項 ✓、沒有 AUDIT ERROR
 *   快  ESLint              eslint .，跟 npm run lint 同一個指令；再餵一份故意寫錯的程式，設定檔裡的規則被拿掉或改鬆就不過；
 *                           倉庫根目錄有 eslint-suppressions.json 也不過。npm test 不跑 ESLint，檢查這一塊的只有這一項
 *   快  型別檢查            typescript 照 tsconfig.json 查 src/ 與進入點：忘了 import、import 了來源沒有的名字、
 *                           呼叫多給引數、對字串或陣列叫沒有的方法；再查幾段故意寫錯的程式，設定改鬆到有一段沒報就不過；
 *                           src/ 的檔或進入點寫了 @ts-nocheck 或 @ts-ignore 也不過
 *   快  沒有人用的匯出      knip 照 knip.jsonc 查 src/：沒有別的檔在用的匯出、沒有人載入的模組；再替每一個模組多加一個沒有人用的
 *                           匯出，有一個模組沒被報就不過，印是哪一支檔載入它的寫法 knip 讀不出
 *   慢  測試                三層各跑一次，條數讀 tap 的 # pass；順便收條數與 balance.test.mjs 印的兩行：
 *                           這一次判的界、三段各自的十個數字
 *   慢  慢的區塊            文件裡產的慢的區塊跟這一次量的一致：三層條數、44 欄超寬的行、平衡三段、
 *                           說明梯子的登場 cap（tools/debut.mjs）；平衡的區間記下來的界（balance-bands.json）跟這一次判的一致。
 *                           條數、平衡三段與界用的是測試那一項收的，這一項不再跑一次模擬
 *   慢  傳奇可達            tools/check-legends.mjs 每種玩法 200 場、定種子：一位傳奇三種玩法都出不來，這一項就失敗
 *   慢  啟動器              dash 照 POSIX sh 真的跑一次 play.sh --levels；有 .git 的樹上 play.sh 在索引裡是可執行的；
 *                           play.sh 找不到 node 時印的兩道安裝指令跟 README.md 那兩行逐字相同
 *
 * 子行程自己判得出過沒過的，看它的 exit code；--audit 的 exit code 永遠是 0，那一項讀它印的每一列來判。
 * 過了也要讓人知道的事（換行那一項沒套用的 .gitignore 規則），一行一件印在那一項的摘要底下。
 * 兩個區塊的項不另開行程：tools/doc-blocks.mjs 只讀檔案系統，在這裡直接叫；慢的區塊要的數在這裡量好交給它。
 * 要用套件的那幾項用的是 npm ci 裝進 node_modules/ 的那一份，少一個就那一項不過、訊息寫著要跑 npm ci；其餘的零相依。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { docBlocks } from './doc-blocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LF = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const NUL = String.fromCharCode(0);
const ESC = String.fromCharCode(27);
const BS = String.fromCharCode(92);
const SHOWN = 40;          // 沒過的那一項，底下最多印幾行
const LEGEND_GAMES = 200;  // 最難出現的那一位在它最常出現的玩法裡也只有幾個百分點：場數少了，掛零的是取樣

/* 子行程不帶這幾個環境變數。GOOD、REG、SAFE、TGT、TRACE 是模擬玩家的開關（改它怎麼選，或逐季多印一行）：
   殼層裡留著一個，測試（平衡三段在裡面）與傳奇跑的就不是同一批遊戲。AGI_MUTATING 是 tools/mutate.mjs 帶的，
   帶著它跑測試會跳過 mutate-anchors.test.mjs 那一條 */
const DROP = ['GOOD', 'REG', 'SAFE', 'TGT', 'TRACE', 'AGI_MUTATING'];
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !DROP.includes(key.toUpperCase())));

/* 跑一個子行程到結束；out 是 stdout 接 stderr（起不來的話再接錯誤訊息） */
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, env: ENV, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
  const stdout = String(r.stdout || '');
  const out = stdout + String(r.stderr || '') + (r.error ? String(r.error.message) : '');
  return { status: r.status, stdout, out };
}
const node = (args, opts) => run(process.execPath, args, opts);
const linesOf = (text) => text.split(LF).map((line) => line.replace(/\s+$/, '')).filter(Boolean);
/* 一個資料夾底下全部的 .mjs：樹根起的相對路徑、正斜線，照名字排 */
const mjsIn = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((name) => name.endsWith('.mjs'))
  .map((name) => dir + '/' + name.split(path.sep).join('/')).sort();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
/* 維護用的套件沒裝齊就回那一項的結果（不過），裝齊了回 null。拉了新的一版、package.json 多了一個套件卻沒重跑 npm ci，也是在這裡失敗 */
function notInstalled(names) {
  const gone = names.filter((name) => !fs.existsSync(path.join(ROOT, 'node_modules', name, 'package.json')));
  if (!gone.length) return null;
  const why = '找不到裝好的 ' + gone.join('、') + '（node_modules/ 底下）：在倉庫根目錄跑一次 npm ci 再跑。玩遊戲不必裝，維護才要';
  return { ok: false, note: '沒裝', detail: [why] };
}
/* 在作業系統的暫存資料夾開一個新的資料夾，把它的路徑交給 fn，fn 做完就刪掉；回傳 fn 回傳的 */
function inTemp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agi-race-check-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
/* 去掉色碼與清畫面的控制碼，只留字 */
const plain = (text) => text.split(CR).join('').replace(new RegExp(ESC + '\\[[0-9;?]*[A-Za-z]', 'g'), '');

/* ── 快的一組 ── */

/* 沒有 .git 的樹（git archive 解開的副本、下載的壓縮檔）執行不了 git ls-files，換行那一項自己讀 .gitignore。
   每一條換成正則：* 不跨 /；結尾是 / 的只比資料夾；中間有 / 的比相對路徑，其餘比名字。
   ! 開頭的反向規則、**、?、[…] 與反斜線這裡不處理：照字面走會掃錯檔，所以那一條不套用、記進 unread，
   換行那一項照判，摘要底下一條一行寫是第幾行的哪一條 —— .gitignore 怎麼寫，都不讓這一項紅。
   這種樹的檔多半是 git archive 照版控放的，被忽略的檔本來就不在裡面 */
const IGNORE_UNREAD = [
  [(line) => line.startsWith('!'), ' ! 開頭的反向規則'],
  [(line) => line.includes('**'), '帶 ** 的規則'],
  [(line) => line.includes('?'), '帶 ? 的規則'],
  [(line) => line.includes('['), '帶 […] 的規則'],
  [(line) => line.includes(BS), '帶反斜線的規則'],
];
function ignoreRules() {
  const file = path.join(ROOT, '.gitignore');
  if (!fs.existsSync(file)) return { rules: [], unread: [] };
  const literal = (part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  const glob = (pat) => new RegExp('^' + pat.split('*').map(literal).join('[^/]*') + '$');
  const rules = [];
  const unread = [];
  fs.readFileSync(file, 'utf8').split(LF).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const hit = IGNORE_UNREAD.find(([test]) => test(line));
    if (hit) {
      unread.push('.gitignore 第 ' + (i + 1) + ' 行「' + line + '」沒套用：這一棵沒有 .git，這一項自己讀 .gitignore，不處理' + hit[1]);
      return;
    }
    const dir = line.endsWith('/');
    const body = (dir ? line.slice(0, -1) : line).replace(/^\//, '');
    rules.push({ dir, anchored: body.includes('/'), re: glob(body) });
  });
  return { rules, unread };
}

/* 換行要掃的檔：樹根起的相對路徑、正斜線、照名字排。
   有 .git 的樹執行 git ls-files：追蹤的，加上沒追蹤也沒被忽略的；哪些算忽略照 git 判（.gitignore、.git/info/exclude、
   使用者自己的全域設定都算）。git 不經過殼層叫；-z 讓每一個路徑原樣、用 NUL 隔開，帶空白與中文的檔名不跳脫、不切開。
   執行不了（叫不起 git、exit code 不是 0、這一棵不是 git 倉庫的根）就回 why，這一項不過：自己讀 .gitignore 判出來的
   是另一批檔，東西壞了以失敗結束，不安靜地換一條路。
   沒有 .git 的樹走檔案系統，不走 .git 與 .gitignore 忽略的檔與資料夾（node_modules/ 等） */
function scanList() {
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    const ask = (args) => {
      const r = run('git', args);
      if (r.status === 0) return { stdout: r.stdout };
      return { why: ['這一棵有 .git，要掃哪些檔照 git 印的，這一次執行 git 失敗：git ' + args.join(' ') + ' '
        + (r.status === null ? '叫不起來，裝好 git、讓它在 PATH 上' : '的 exit code 是 ' + r.status + '，照底下 git 印的修好')
        + '。要在沒有 git 的地方查換行，用 git archive 解開的副本（沒有 .git，照 .gitignore 判）',
      ...linesOf(r.out).slice(0, 5)] };
    };
    const top = ask(['rev-parse', '--show-toplevel']);
    if (top.why) return top;
    if (path.relative(ROOT, path.resolve(top.stdout.trim())) !== '') {
      return { why: ['這一棵有 .git，卻不是 git 倉庫的根（git 印的根是 ' + top.stdout.trim() + '）：讀不到這一棵要掃哪些檔'] };
    }
    const r = ask(['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    if (r.why) return r;
    return { files: [...new Set(r.stdout.split(NUL).filter(Boolean))].sort(byName), how: '照 git ls-files：追蹤的與沒追蹤也沒被忽略的', unread: [] };
  }
  const { rules, unread } = ignoreRules();
  const ignored = (rel, name, isDir) => rules.some((rule) => (!rule.dir || isDir)
    && rule.re.test(rule.anchored ? rel : name));
  const files = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const rel = path.relative(ROOT, full).split(path.sep).join('/');
      if (ent.name === '.git' || ignored(rel, ent.name, ent.isDirectory())) continue;
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) files.push(rel);
    }
  };
  walk(ROOT);
  const how = '這一棵沒有 .git：照 .gitignore 判' + (unread.length ? '，' + unread.length + ' 條沒套用' : '');
  return { files: files.sort(byName), how, unread };
}

/* 換行：讀工作區裡的那一份，因為壞掉的是它（CR 混進 play.sh，shebang 就多一個看不見的字元）。
   索引裡有、工作區已經刪掉的與不是一般檔的（符號連結、子模組）不判；前 8000 個位元組有 NUL 的是二進位、不判，
   跟 git 判二進位的辦法一樣 */
function newlines() {
  const list = scanList();
  if (list.why) return { ok: false, note: '這一棵有 .git，執行不了 git', detail: list.why };
  const bad = [];
  let files = 0;
  for (const rel of list.files) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.lstatSync(full).isFile()) continue;
    const buf = fs.readFileSync(full);
    if (buf.subarray(0, 8000).includes(0)) continue;
    files++;
    const text = buf.toString('latin1');
    const crlf = text.split(CR + LF).length - 1;
    const lone = text.split(LF).length - 1 - crlf;
    const cr = text.split(CR).length - 1;
    if (/\.(cmd|bat)$/i.test(rel)) {
      if (!crlf || lone || cr !== crlf) {
        bad.push(rel + '：每一行都要是 CRLF，現在 CRLF ' + crlf + ' 個、只有 LF 的 ' + lone + ' 個');
      }
    } else if (cr) {
      const at = text.slice(0, text.indexOf(CR)).split(LF).length;
      bad.push(rel + '：要 LF，裡面有 ' + cr + ' 個 CR（第一個在第 ' + at + ' 行）');
    }
  }
  return { ok: !bad.length, note: files + ' 個檔（' + list.how + '）', detail: bad, info: list.unread };
}

/* 快的區塊與衝突記號：文件裡由 tools/doc-blocks.mjs 產的快的區塊跟樹上數的一致、記號成對、沒有衝突記號。
   同一支程式在這裡跑（不另開行程）；--write 時照樹寫回 */
const blocks = () => docBlocks({ write });

/* 畫面：--audit 把判定印給人看、exit code 永遠是 0，所以這裡讀它印的每一列。
   每一組都要讀到至少一列：讀不到表示輸出的形狀變了，照樣算沒過 */
function audit() {
  const r = node(['agi-race.mjs', '--audit', '--cols', '98']);
  const lines = plain(r.out).split(LF);
  const bad = [];
  if (r.status !== 0) bad.push('--audit 的 exit code 是 ' + r.status + '，該是 0');
  const crash = lines.findIndex((line) => line.includes('AUDIT ERROR'));
  if (crash >= 0) bad.push(...lines.slice(crash, crash + 12));
  const wide = lines.map((line) => /超寬的行：(\d+)/.exec(line)).find(Boolean);
  if (!wide) bad.push('找不到「超寬的行：N」那一行');
  else if (wide[1] !== '0') bad.push('超寬的行：' + wide[1] + '，該是 0（是哪幾行：--audit --cols 98 印在最後）');
  for (const head of ['時間線分頁：', '結算頁段落：']) {
    const line = lines.find((one) => one.startsWith(head));
    if (!line) bad.push('找不到「' + head + '」那一行');
    else if (!line.includes('✓')) bad.push(line.trim());
  }
  const groups = [
    ['各終端高度的核心狀態', /^\s+\d+ 列：儀表板/, '✓ 核心狀態完整'],
    ['選單在各終端高度放不放得下', /@\d+列\s*\d+ 行/, '✓ 放得下'],
  ];
  const seen = [];
  for (const [name, re, good] of groups) {
    const rows = lines.filter((line) => re.test(line));
    if (!rows.length) bad.push('找不到「' + name + '」那幾列');
    for (const row of rows) if (!row.includes(good)) bad.push(row.trim());
    seen.push(rows.length);
  }
  const note = wide ? '超寬的行 ' + wide[1] + '；核心狀態 ' + seen[0] + ' 列、選單高度 ' + seen[1] + ' 列' : '';
  return { ok: !bad.length, note, detail: bad };
}

/* 規則清單的體檢。樹上一處違規都沒有，所以設定檔裡的一條規則被拿掉或改鬆，eslint . 照樣通過。
   這裡把故意寫錯的程式用 --stdin 餵給 ESLint（不在樹裡放寫錯的檔：放了會被 eslint . 掃到），
   風格規則交給 ESLint 的每一條至少一段，每一段都要被報。
   檔名放在 src/ 底下一層的資料夾：那幾條只掃 src/，範圍被改窄成只看最上層也會不過。
   判的是那一段有沒有被報、不看是哪一條規則報的：換一條規則檢查同一件事，照樣過 */
const PROBE_FILE = 'src/core/eslint-probe.mjs';
const PROBES = [
  ['R2 大寫的名字是函式（function 宣告）', ['export function SHOUT() { return 1; }']],
  ['R2 大寫的名字是函式（const 接箭頭）', ['export const YELL = () => 1;']],
  /* 這兩段都呼叫了那支函式：沒有人呼叫的話，no-unused-vars 也會報，R2 改回只看匯出就看不出來 */
  ['R2 大寫的名字是函式（function 宣告，沒有匯出）', [
    'function BARK() { return 1; }',
    'export const barked = BARK();']],
  ['R2 大寫的名字是函式（const 接箭頭，寫在函式裡面）', [
    'export function howls() {',
    '  const HOWL = () => 1;',
    '  return HOWL();',
    '}']],
  ['R3 白名單以外的單字元名字', ['export const q = 1;']],
  ['R4 匯出的名字以型別結尾（變數）', ['export const countNum = 1;']],
  ['R4 匯出的名字以型別結尾（函式）', ['export function nameStr() { return 1; }']],
  ['R7 內層的名字蓋掉外層同名的', [
    'export function outer(aa) {',
    '  const bb = aa;',
    '  const inner = () => { const bb = 2; return bb; };',
    '  return bb + inner();',
    '}']],
  ['R7 內層的名字蓋掉外層同名的，外層宣告在後面', [
    'export function deeper(cc) {',
    '  const inner = () => { const dd = 2; return dd; };',
    '  const dd = cc + inner();',
    '  return dd;',
    '}']],
  ['R12 一個函式的判斷點超過 40（41 個 &&）', [
    'export function busy(aa) {',
    '  return ' + Array(42).fill('aa').join(' && ') + ';',
    '}']],
  ['R18 import 大括號內的名字沒照字母排', [
    "import { writeFileSync, readFileSync } from 'node:fs';",
    'export { readFileSync, writeFileSync };']],
  ['R18 import 的路徑沒照字母排', [
    "import { later } from './b.mjs';",
    "import { first } from './a.mjs';",
    'export { first, later };']],
  ['R20 import 了卻沒有人讀的名字', ["import { join } from 'node:path';"]],
  ['R20 條件是常數的 if', [
    'export function never() {',
    '  if (0) { return 1; }',
    '  return 2;',
    '}']],
  ['R21 用 == 比較', ['export function same(aa, bb) { return aa == bb; }']],
  ['R21 用 var', ['export var legacy = 1;']],
];
function eslintProbes(bin) {
  const lines = [];
  const spans = PROBES.map(([what, code]) => {
    const from = lines.length + 1;
    lines.push(...code);
    return { what, from, to: lines.length, first: code[0] };
  });
  const r = node([bin, '--stdin', '--stdin-filename', PROBE_FILE, '--format', 'json'], { input: lines.join(LF) + LF });
  let report = null;
  try { report = JSON.parse(r.stdout); } catch { /* 不是 JSON：下面把 ESLint 印的照印出來 */ }
  if (!Array.isArray(report) || report.length !== 1) {
    return ['規則清單的體檢：ESLint 沒有印出一份 JSON 報告（exit code ' + r.status + '）：', ...linesOf(r.out).slice(0, 20)];
  }
  const messages = report[0].messages;
  const fatal = messages.filter((one) => one.fatal);
  if (fatal.length) {
    return ['規則清單的體檢：ESLint parse 不了餵給它的程式：'
      + fatal.map((one) => '第 ' + one.line + ' 行 ' + one.message).join('；')];
  }
  const hit = messages.filter((one) => one.severity === 2).map((one) => one.line);
  const missed = spans.filter(({ from, to }) => !hit.some((line) => line >= from && line <= to));
  if (!missed.length) return [];
  return ['規則清單的體檢：故意寫錯的 ' + spans.length + ' 段裡有 ' + missed.length + ' 段 ESLint 沒報，該是 0 段'
    + '（eslint.config.mjs 裡檢查它的那一條被拿掉、範圍改窄或選項改鬆）：',
  ...missed.map(({ what, first }) => '  ' + what + '：' + first)];
}

/* ESLint：跟 npm run lint 同一個指令掃一遍，再做規則清單的體檢。ESLint 讀到倉庫根目錄的 SUPPRESSIONS，寫在裡面的違規就不報；
   每一條規則都是一處都不准有，所以那個檔在，這一項就不過，裡面是空的也一樣 */
const SUPPRESSIONS = 'eslint-suppressions.json';
function eslint() {
  const gone = notInstalled(['eslint', 'eslint-plugin-simple-import-sort']);
  if (gone) return gone;
  const bin = path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
  const r = node([bin, '.']);
  const meaning = { 1: '1 是有違規', 2: '2 是設定檔寫壞了，或 ESLint 自己出錯' }[r.status];
  const kept = fs.existsSync(path.join(ROOT, SUPPRESSIONS));
  const missed = eslintProbes(bin);
  const detail = [
    ...(kept ? ['倉庫根目錄有 ' + SUPPRESSIONS + '：寫在裡面的違規 ESLint 不報。把這個檔刪掉，再照 npm run lint 印的改程式'] : []),
    ...missed,
    ...(r.status === 0 ? [] : [meaning, ...linesOf(r.out)].filter(Boolean)),
  ];
  return { ok: !detail.length && r.status === 0, note: 'exit code ' + r.status + (kept ? '；有 ' + SUPPRESSIONS : '')
    + (missed.length ? '；規則清單的體檢沒過' : '；故意寫錯的 ' + PROBES.length + ' 段都報了'), detail };
}

/* 設定的體檢。tsconfig.json 改鬆了（例如 checkJs 改成 false），型別檢查什麼都不報，照樣過。
   所以該報的每一種錯各寫一段，一段一個檔放進暫存資料夾，那裡的設定檔 extends 倉庫的 tsconfig.json、
   只換掉要查哪些檔，再跑一次 typescript：每一段都要被報。
   source.mjs 是給那幾段 import 的：只有 plusOne 一個匯出，收一個引數 */
const TYPE_SOURCE = 'export const plusOne = (count) => count + 1;';
const TYPE_PROBES = [
  ['忘了 import', ['export const total = plusOne(1);']],
  ['import 了來源沒有的名字', [
    "import { plusTwo } from './source.mjs';",
    'export const total = plusTwo;']],
  ['呼叫多給引數', [
    "import { plusOne } from './source.mjs';",
    'export const total = plusOne(1, 2);']],
  ['對字串叫沒有的方法', ["export const total = 'aa'.push('bb');"]],
  ['對陣列叫沒有的方法', ["export const total = ['aa'].trim();"]],
];
function typeProbes(bin) {
  return inTemp((dir) => {
    const put = (name, text) => fs.writeFileSync(path.join(dir, name), text + LF);
    const spots = TYPE_PROBES.map(([what, code], i) => ({ what, code, file: 'probe' + (i + 1) + '.mjs' }));
    for (const { file, code } of spots) put(file, code.join(LF));
    put('source.mjs', TYPE_SOURCE);
    const base = path.join(ROOT, 'tsconfig.json').split(path.sep).join('/');
    put('tsconfig.json', JSON.stringify({ extends: base, files: spots.map(({ file }) => file), include: [] }));
    const lines = linesOf(node([bin, '-p', 'tsconfig.json', '--pretty', 'false'], { cwd: dir }).out);
    const missed = spots.filter(({ file }) => !lines.some((line) => line.startsWith(file + '(')));
    if (!missed.length) return [];
    return ['設定的體檢：故意寫錯的 ' + spots.length + ' 段裡有 ' + missed.length + ' 段 typescript 沒報，該是 0 段'
      + '（tsconfig.json 的 compilerOptions 被改鬆）：',
    ...missed.map(({ what, code }) => '  ' + what + '：' + code.at(-1)),
    ...lines.filter((line) => !line.startsWith('probe'))];
  });
}

/* 寫在程式裡、讓 typescript 有錯也不報的兩種字，與各自不報哪裡。files 有一行寫了其中一種，回傳的就多一句，印出是哪一個檔、哪一行。
   照字面找，註解裡只是提到也算。不分大小寫：typescript 讀 @ts-nocheck 就不分大小寫。
   @ts-expect-error 不列進來：它底下那一行沒有錯的時候，typescript 自己會報 */
const TYPE_MUTES = [
  ['@ts-nocheck', '整個檔都不查'],
  ['@ts-ignore', '下一行的錯不報'],
];
function typeMutes(files) {
  const muted = [];
  for (const rel of files) {
    fs.readFileSync(path.join(ROOT, rel), 'utf8').split(LF).forEach((line, i) => {
      for (const [word, effect] of TYPE_MUTES) {
        if (!line.toLowerCase().includes(word)) continue;
        muted.push(rel + ' 第 ' + (i + 1) + ' 行寫了 ' + word + '（' + effect + '）：拿掉它，照 typescript 報的改');
      }
    });
  }
  return muted;
}

/* 型別檢查：設定在 tsconfig.json（寬鬆，只查 src/ 與進入點）。--listFiles 讓它把查了哪些檔也印出來：
   src/ 有一個模組、或進入點不在裡面就不過，設定檔的 include 改窄了不會安靜地少查。查完再做設定的體檢，
   再找這幾個檔裡的 @ts-nocheck 與 @ts-ignore。摘要的「N 處」只數查 src/ 與進入點那一次報的，不數設定的體檢印的 */
function types() {
  const gone = notInstalled(['typescript']);
  if (gone) return gone;
  const bin = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const r = node([bin, '-p', 'tsconfig.json', '--pretty', 'false', '--listFiles']);
  const lines = linesOf(r.out);
  const looked = new Set(lines.filter((line) => path.isAbsolute(line))
    .map((line) => path.relative(ROOT, line).split(path.sep).join('/')));
  const modules = mjsIn('src');
  const skipped = [...modules, 'agi-race.mjs'].filter((name) => !looked.has(name));
  const errors = lines.filter((line) => !path.isAbsolute(line));
  const detail = r.status === 0 ? [] : [...errors];
  if (skipped.length && (r.status === 0 || !errors.length)) {
    detail.push('這幾個檔沒有查到，tsconfig.json 的 include 要蓋到整個 src/ 與 agi-race.mjs：' + skipped.join('、'));
  }
  const missed = typeProbes(bin);
  const muted = typeMutes([...modules, 'agi-race.mjs']);
  detail.unshift(...missed, ...muted);
  const found = r.status !== 0 ? errors.filter((line) => /: error TS[0-9]+:/.test(line)).length + ' 處'
    : skipped.length ? skipped.length + ' 個檔沒有查到' : '查了 ' + modules.length + ' 個模組與進入點';
  return { ok: r.status === 0 && !skipped.length && !missed.length && !muted.length, detail,
    note: found + (muted.length ? '；' + muted.length + ' 行寫了 @ts-nocheck 或 @ts-ignore' : '')
      + (missed.length ? '；設定的體檢沒過' : '；故意寫錯的 ' + TYPE_PROBES.length + ' 段都報了') };
}

/* 給 knip 的旗標。knip 也可以把現有的違規寫進一個檔、之後不報；--no-suppressions 讓它不讀那個檔，一處都不准有 */
const KNIP = ['--include', 'files,exports', '--no-suppressions', '--no-progress'];
/* 在暫存資料夾 dir 跑一次 knip，回傳它報了哪幾個檔。--no-gitignore：暫存資料夾要是在別的 git 倉庫裡面，
   knip 會照那個倉庫的 .gitignore 少看檔 */
function knipReports(bin, dir) {
  const r = node([bin, ...KNIP, '--no-gitignore', '--reporter', 'json'], { cwd: dir });
  let report = null;
  try { report = JSON.parse(r.stdout); } catch { /* 不是 JSON：下面把 knip 印的照印出來 */ }
  if (!report) throw new Error('knip 的體檢沒跑完，knip 的 exit code 是 ' + r.status + '：' + LF + r.out);
  return new Set(report.issues.map((one) => one.file));
}

/* knip 的體檢。一支檔載入模組的寫法，knip 讀不出用了哪幾個匯出，就把那個模組的匯出全部當成有人用；knip.jsonc 排除了一個模組，
   那個模組的匯出也不報。碰到這兩種，那個模組裡沒有人用的匯出不會被報出來，這一項照樣過。
   所以把這一棵抄到暫存資料夾，src/ 每一個有匯出的模組在檔尾多一個沒有人用的匯出，再跑一次 knip：每一個模組都要被報 */
const NOBODY = LF + 'export const nobodyReads = 1;' + LF + 'void nobodyReads;' + LF;
function knipProbe(bin) {
  const modules = mjsIn('src').filter((rel) => readText(rel).split(LF).some((line) => line.startsWith('export ')));
  const reported = inTemp((dir) => {
    for (const name of ['package.json', 'knip.jsonc', 'agi-race.mjs', 'src', 'test', 'tools']) {
      fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
    }
    for (const mod of modules) fs.appendFileSync(path.join(dir, mod), NOBODY);
    return knipReports(bin, dir);
  });
  const hidden = modules.filter((mod) => !reported.has(mod));
  const lines = [];
  if (hidden.length) {
    lines.push('knip 的體檢：' + modules.length + ' 個模組各多一個沒有人用的匯出，有 ' + hidden.length + ' 個模組 knip 沒報，該是 0 個：');
    const blamed = whoHides(bin, hidden);
    for (const { rel, mod } of blamed) lines.push('  ' + mod + '：' + rel + ' 載入它的寫法，knip 讀不出用了哪幾個匯出');
    if (blamed.length) {
      lines.push("  載入的那一行就寫出用到的名字：const { 名字 } = await import('…')，或 import { 名字 } from '…'");
      lines.push("  要用整個模組，就寫 const M = await import('…')、再寫 M.名字；M[變數]、把整個 M 傳給函式，knip 一樣讀不出");
    }
    const rest = hidden.filter((mod) => !blamed.some((one) => one.mod === mod));
    if (rest.length) lines.push('  每一支檔載入的寫法 knip 都讀得出，看 knip.jsonc 是不是排除了或改鬆了：' + rest.join('、'));
  }
  return { count: modules.length, lines };
}
/* 是哪一支檔的寫法。提到那幾個模組的檔，一支一個資料夾，旁邊放那幾個模組、內容只有 NOBODY，一次跑完：
   資料夾裡還是沒被報的模組，就是那一支檔的寫法讓 knip 讀不出的 */
function whoHides(bin, hidden) {
  return inTemp((dir) => {
    const put = (rel, text) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    };
    const pairs = [];
    const entry = [];
    for (const rel of ['agi-race.mjs', ...mjsIn('src'), ...mjsIn('test'), ...mjsIn('tools')]) {
      const text = readText(rel);
      const box = 'box' + entry.length + '/';
      entry.push(box + rel);
      put(box + rel, text);
      for (const mod of hidden) {
        if (mod === rel || !text.includes('/' + path.posix.basename(mod))) continue;
        put(box + mod, NOBODY);
        pairs.push({ rel, mod, at: box + mod });
      }
    }
    put('package.json', JSON.stringify({ name: 'probe', type: 'module' }));
    put('knip.json', JSON.stringify({ entry, project: ['*/src/**/*.mjs'] }));
    const reported = knipReports(bin, dir);
    return pairs.filter(({ at }) => !reported.has(at));
  });
}

/* 沒有人用的匯出：knip 照 knip.jsonc 從進入點、測試與工具一路 import 過去，src/ 裡沒有別的檔在用的匯出、
   沒有人載入的模組都報。只有測試在用的匯出算有人用。只在自己的檔裡用的，把 export 拿掉：公開面由呼叫端決定，文件提到它不是留著的理由。
   過了的時候它印的字（設定檔裡多寫了一條這一類）接在摘要底下。跑完再做 knip 的體檢 */
function unused() {
  const gone = notInstalled(['knip']);
  if (gone) return gone;
  const bin = path.join(ROOT, 'node_modules', 'knip', 'bin', 'knip.js');
  const r = node([bin, ...KNIP]);
  const lines = linesOf(plain(r.out));
  const passed = r.status === 0;
  if (!passed && r.status !== 1) return { ok: false, note: 'knip 沒跑完，exit code ' + r.status, detail: lines };
  const why = passed ? [] : ['Unused exports 是沒有別的檔在用的匯出：把 export 拿掉，自己的檔裡也沒在用就整個刪掉。'
    + 'Unused files 是沒有人載入的模組', ...lines];
  const probe = knipProbe(bin);
  return { ok: passed && !probe.lines.length, detail: [...probe.lines, ...why], info: passed ? lines : [],
    note: (passed ? 'src/ 的匯出都有別的檔在用，每一個模組都有人載入' : 'exit code ' + r.status)
      + (probe.lines.length ? '；knip 的體檢沒過' : '；故意加的 ' + probe.count + ' 個都報了') };
}

/* ── 慢的一組 ── */

/* tap 裡每一條沒過的測試：名字、檔:行、訊息的第一行。describe 只因為底下有一條沒過而跟著 not ok 的不列 */
function failuresOf(tap) {
  const lines = tap.split(LF);
  const root = ROOT.split(path.sep).join('/').toLowerCase() + '/';
  const unquote = (text) => text.replace(/^'|'$/g, '');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const head = /^(\s*)not ok \d+ - (.*)$/.exec(lines[i]);
    if (!head) continue;
    const pad = head[1] + '  ';
    let where = '';
    let why = '';
    let type = '';
    for (let j = i + 1; j < lines.length && lines[j].startsWith(pad); j++) {
      const one = lines[j].slice(pad.length);
      if (one === '...') break;
      if (one.startsWith('location: ')) where = unquote(one.slice(10)).split('\\\\').join('/').split('\\').join('/');
      else if (one.startsWith('failureType: ')) type = unquote(one.slice(13));
      else if (one.startsWith('error: ')) {
        why = one.slice(7) === '|-' ? String(lines[j + 1] || '').trim() : unquote(one.slice(7));
      }
    }
    if (type === 'subtestsFailed') continue;
    if (where.toLowerCase().startsWith(root)) where = where.slice(root.length);
    out.push(head[2] + (where ? '（' + where + '）' : '') + (why ? '：' + why : ''));
  }
  return out;
}

/* 測試那一項順便收的數，給慢的區塊那一項：三層各幾條、平衡三段與這一次判的界。測試沒過就不收：沒過的那一次數的不算數 */
const measured = { tests: null, bands: null, balance: null, why: {} };
/* balance.test.mjs 的 BB1 過了才用 t.diagnostic 印的兩行（tap 裡是 # 開頭）：平衡的區間這一次判的界（名字 → [下界, 上界] 的 JSON）；
   三段各自的十個數字（種子 1、301、601 各 300 場，跟 tools/balance.mjs --json 印的同一個形狀，三份排成一個陣列）。
   三段九百場測試本來就要跑，這裡收它算的，一次一鍵檢查只跑這一次 */
const BANDS = /^\s*# 平衡的區間 (\{.*\})\s*$/m;
const SEGMENTS = /^\s*# 平衡三段 (\[.*\])\s*$/m;

/* 測試：三層各跑一次。檔案清單在這裡列，不靠殼層展開 *（Windows 的 cmd 不展開） */
function tests() {
  const bad = [];
  const parts = [];
  const counts = {};
  let judged = null;
  let played = null;
  let total = 0;
  for (const layer of ['unit', 'contract', 'regression']) {
    const dir = path.join(ROOT, 'test', layer);
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.test.mjs')).sort()
      .map((name) => path.join('test', layer, name));
    const t0 = Date.now();
    const r = node(['--test', '--test-reporter=tap', ...files]);
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const num = (key) => {
      const m = new RegExp('^# ' + key + ' (\\d+)$', 'm').exec(r.stdout);
      return m ? +m[1] : null;
    };
    const [pass, fail, cancelled] = [num('pass'), num('fail'), num('cancelled')];
    total += pass || 0;
    counts[layer] = pass;
    judged = judged || BANDS.exec(r.stdout);
    played = played || SEGMENTS.exec(r.stdout);
    parts.push(layer + ' ' + pass + ' 條 ' + sec + ' 秒');
    if (r.status !== 0 || fail !== 0 || cancelled !== 0 || !pass) {
      bad.push(layer + '：exit code ' + r.status + '，# pass ' + pass + '、# fail ' + fail + '、# cancelled ' + cancelled);
      bad.push(...failuresOf(r.stdout).map((line) => '  ' + line));
      if (pass === null) bad.push(...linesOf(r.out).slice(0, 10));
    }
  }
  if (bad.length) {
    for (const key of ['tests', 'bands', 'balance']) {
      measured.why[key] = '測試那一項沒過：條數、平衡三段與這一次判的界不收';
    }
  } else {
    measured.tests = counts;
    if (judged) measured.bands = JSON.parse(judged[1]);
    else measured.why.bands = 'balance.test.mjs 的 BB1 沒印「平衡的區間」那一行';
    if (played) measured.balance = JSON.parse(played[1]);
    else measured.why.balance = 'balance.test.mjs 的 BB1 沒印「平衡三段」那一行';
  }
  return { ok: !bad.length, note: '共 ' + total + ' 條（' + parts.join('、') + '）', detail: bad };
}

/* 慢的區塊：說明梯子的登場 cap（tools/debut.mjs --json）與 44 欄的 --audit 在這裡量，條數、平衡三段與這一次判的界
   用測試那一項收的；量好交給 tools/doc-blocks.mjs 比或寫回。量不到的那一塊不比、不寫，這一項就不過 */
function slowBlocks() {
  const bad = [];
  const d = node([path.join('tools', 'debut.mjs'), '--json']);
  let debut = null;
  try { debut = JSON.parse(d.stdout); } catch { /* 不是 JSON：下面把它印的照印出來 */ }
  if (d.status !== 0 || !debut) {
    bad.push('tools/debut.mjs --json 沒量完（exit code ' + d.status + '）：');
    bad.push(...linesOf(d.out).slice(0, 10));
    measured.why.debut = 'tools/debut.mjs 沒量完';
    debut = null;
  }
  const a = node(['agi-race.mjs', '--audit', '--cols', '46']);
  const wide = plain(a.out).split(LF).map((line) => /超寬的行：(\d+)/.exec(line)).find(Boolean);
  if (a.status !== 0 || !wide) measured.why.audit46 = '--audit --cols 46 的 exit code 是 ' + a.status + (wide ? '' : '、找不到「超寬的行：N」');
  const res = docBlocks({ write, slow: {
    tests: measured.tests,
    audit46: a.status === 0 && wide ? +wide[1] : null,
    balance: measured.balance,
    bands: measured.bands,
    debut,
    why: measured.why,
  } });
  return { ok: res.ok && !bad.length, note: res.note, detail: [...bad, ...res.detail] };
}

/* 傳奇可達：每一位傳奇是一整頁手寫的內容，三種玩法都出不來就沒有人讀得到，測試層沒有檢查這一件。
   定種子，同一棵樹每次跑的是同一批場次 */
function legends() {
  const r = node([path.join('tools', 'check-legends.mjs'), String(LEGEND_GAMES), '--seed', '1']);
  const verdict = linesOf(r.out).filter((line) => /^\s+[✓✗] 三種玩法/.test(line))
    .map((line) => line.trim().replace(/^[✓✗] /, ''));
  return { ok: r.status === 0, note: verdict.join('；'), detail: r.status === 0 ? [] : linesOf(r.out) };
}

/* PATH 的鍵：Windows 上可能叫 Path */
const pathKey = () => Object.keys(ENV).find((key) => key.toUpperCase() === 'PATH') || 'PATH';

/* 找 dash：先找 PATH。Windows 上 PowerShell 與 cmd 的 PATH 通常沒有 Git for Windows 的 usr/bin，
   就照 git --exec-path（…/mingw64/libexec/git-core）往上三層找那裡的 dash.exe */
function findDash() {
  const exe = process.platform === 'win32' ? 'dash.exe' : 'dash';
  const dirs = String(ENV[pathKey()] || '').split(path.delimiter).filter(Boolean);
  if (process.platform === 'win32') {
    const exec = run('git', ['--exec-path']);
    if (exec.status === 0) dirs.push(path.resolve(exec.stdout.trim(), '..', '..', '..', 'usr', 'bin'));
  }
  return dirs.map((dir) => path.join(dir, exe)).find((file) => fs.existsSync(file)) || null;
}

/* 找不到 node 時 play.sh 印的兩道安裝指令，要跟 README.md 安裝那一節「Linux：」「macOS：」底下那兩行逐字相同：
   兩邊各寫一次，改了一邊另一邊不會跟著動。比的是字、不跑 play.sh，每一個作業系統上結果都一樣。
   play.sh 那一段是 command -v node 之後的 here-document，結束記號沒加引號就照 sh 的規則展開：反斜線接 $、`、反斜線
   拿掉那個反斜線，$NEED_MAJOR 換成 play.sh 裡寫的值；別的展開這裡不處理，讀不出就不過。回傳對不上的每一行 */
const INSTALL = [['Linux / WSL2', 'Linux：'], ['macOS', 'macOS：']];
function installGaps() {
  const sh = fs.readFileSync(path.join(ROOT, 'play.sh'), 'utf8').split(LF);
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').split(LF);
  const need = sh.map((line) => /^NEED_MAJOR=([0-9]+)(\s|$)/.exec(line)).find(Boolean);
  if (!need) return ['play.sh 裡找不到「NEED_MAJOR=數字」那一行：印出來的版本號讀不到'];
  const from = sh.findIndex((line) => line.includes('command -v node'));
  const at = from < 0 ? -1 : sh.findIndex((line, i) => i > from && /<<-?\s*(['"]?)[A-Za-z_]+\1\s*$/.test(line));
  if (at < 0) return ['play.sh 裡找不到 command -v node 之後的 here-document（找不到 node 時印的那一段）'];
  const [, tabs, quote, word] = /<<(-?)\s*(['"]?)([A-Za-z_]+)\2\s*$/.exec(sh[at]);
  const body = (i) => (tabs ? sh[i].replace(/^\t+/, '') : sh[i]);
  let end = at + 1;
  while (end < sh.length && body(end) !== word) end++;
  if (end >= sh.length) return ['play.sh 第 ' + (at + 1) + ' 行開的 here-document 到檔尾都沒有結尾的 ' + word];
  /* 不加引號的 here-document 印出來的樣子；讀不出的展開回 null */
  const expand = (text) => {
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === BS && ['$', '`', BS].includes(text[i + 1])) out += text[++i];
      else if (ch === '`') return null;
      else if (ch === '$') {
        const name = /^(?:NEED_MAJOR(?![A-Za-z0-9_])|\{NEED_MAJOR\})/.exec(text.slice(i + 1));
        if (name) {
          out += need[1];
          i += name[0].length;
        } else if (/^[A-Za-z_{(0-9@*#?$!-]/.test(text.slice(i + 1))) return null;
        else out += ch;
      } else out += ch;
    }
    return out;
  };
  const bad = [];
  for (const [label, title] of INSTALL) {
    const k = sh.findIndex((line, i) => i > at && i < end && body(i).trim() === label);
    let j = k + 1;
    while (k >= 0 && j < end && !body(j).trim()) j++;
    if (k < 0 || j >= end) {
      bad.push('play.sh 找不到 node 時印的那一段裡沒有「' + label + '」那一道（標題自己一行、指令在下一行）');
      continue;
    }
    const printed = quote ? body(j) : expand(body(j));
    if (printed === null) {
      bad.push('play.sh 第 ' + (j + 1) + ' 行（「' + label + '」那一道）有這裡讀不出的展開：只處理 $NEED_MAJOR 與反斜線跳脫');
      continue;
    }
    const r = readme.findIndex((line) => line.trim() === title);
    const fence = r < 0 ? -1 : readme.findIndex((line, i) => i > r && line.startsWith('```'));
    if (fence < 0 || fence + 1 >= readme.length || readme[fence + 1].startsWith('```')) {
      bad.push('README.md 找不到「' + title + '」底下的那一道指令（標題之後第一個程式碼區塊的第一行）');
      continue;
    }
    const said = printed.replace(/^\s+/, '');
    const want = readme[fence + 1];
    if (said === want) continue;
    let col = 0;
    while (col < said.length && said[col] === want[col]) col++;
    bad.push('play.sh 找不到 node 時印的「' + label + '」那一道，跟 README.md「' + title + '」底下那一行不一樣'
      + '（從第 ' + (col + 1) + ' 個字起）：');
    bad.push('  play.sh 第 ' + (j + 1) + ' 行印的：' + said);
    bad.push('  README.md 第 ' + (fence + 2) + ' 行寫的：' + want);
  }
  return bad;
}

/* 啟動器。play.sh 要是純 POSIX sh：有人 sh play.sh，Debian／Ubuntu 的 sh 就是 dash；而 dash -n 只看語法，
   ${BASH_SOURCE[0]} 這種 bash 寫法它照過，所以真的跑一次。不在倉庫裡跑（它要自己找到自己在哪），
   PATH 前面放 dash 那一層（dirname、readlink 在那裡），印的要跟直接跑 node agi-race.mjs --levels 一樣。
   可執行位元只記在 git 索引裡（Windows 的檔案系統沒有這個位元），所以讀 git ls-files -s 的 mode。
   樹上沒有 .git（git archive 解開的副本、下載的壓縮檔）就沒有索引可讀：那一小項不判、摘要寫明沒讀，
   整項過不過看 dash 那一半 */
function launcher() {
  const bad = [];
  let bit = '';
  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    bit = '這一棵沒有 .git：可執行位元沒讀';
  } else {
    const top = run('git', ['rev-parse', '--show-toplevel']);
    if (top.status !== 0 || path.relative(ROOT, path.resolve(top.stdout.trim())) !== '') {
      bad.push('這一棵有 .git，卻不是 git 倉庫的根：play.sh 的可執行位元只記在 git 索引裡，讀不到');
    } else {
      const mode = run('git', ['ls-files', '-s', '--', 'play.sh']).stdout.trim().split(' ')[0];
      if (mode === '100755') bit = 'play.sh 是 100755';
      else {
        bad.push('play.sh 在 git 索引裡的 mode 是 ' + (mode || '（不在索引裡）')
          + '，該是 100755（git update-index --chmod=+x play.sh）');
      }
    }
  }
  const dash = findDash();
  if (!dash) {
    bad.push('找不到 dash：這一項用 dash 照 POSIX sh 跑 play.sh。'
      + 'Debian／Ubuntu 內建；Windows 上在 Git for Windows 的 usr/bin');
  } else {
    const env = { ...ENV, [pathKey()]: path.dirname(dash) + path.delimiter + (ENV[pathKey()] || '') };
    const viaSh = run(dash, [path.join(ROOT, 'play.sh'), '--levels'], { cwd: os.tmpdir(), env });
    const direct = node(['agi-race.mjs', '--levels']);
    if (viaSh.status !== 0) {
      bad.push('dash 跑 play.sh --levels 的 exit code 是 ' + viaSh.status + '，該是 0：');
      bad.push(...linesOf(viaSh.out).slice(0, 10));
    } else if (viaSh.stdout !== direct.stdout || !direct.stdout) {
      bad.push('dash 跑 play.sh --levels 印的跟直接跑 node agi-race.mjs --levels 不一樣');
    }
  }
  bad.push(...installGaps());
  const note = bad.length ? bit : [bit, 'dash 跑 --levels 跟直接跑一樣', '找不到 node 時印的兩道安裝指令跟 README 一樣']
    .filter(Boolean).join('；');
  return { ok: !bad.length, note, detail: bad };
}

/* 順序就是印的順序，快的在前；名字是最後一行「沒過：…」列的那個。慢的區塊要排在測試後面：它用測試那一項收的數 */
const ITEMS = [
  { name: '換行', fast: true, run: newlines },
  { name: '快的區塊與衝突記號', fast: true, run: blocks },
  { name: '畫面（--audit 98 欄）', fast: true, run: audit },
  { name: 'ESLint', fast: true, run: eslint },
  { name: '型別檢查', fast: true, run: types },
  { name: '沒有人用的匯出', fast: true, run: unused },
  { name: '測試', fast: false, run: tests },
  { name: '慢的區塊', fast: false, run: slowBlocks },
  { name: '傳奇可達', fast: false, run: legends },
  { name: '啟動器', fast: false, run: launcher },
];

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--fast' && arg !== '--write')) {
  console.log('用法：node tools/check.mjs [--fast] [--write]（npm run check 的旗標接在 -- 後面）');
  process.exit(2);
}
const fast = args.includes('--fast');
const write = args.includes('--write');
const todo = ITEMS.filter((item) => item.fast || !fast);
console.log('一鍵檢查' + (fast ? ' --fast' : '') + (write ? ' --write' : '') + '：' + (fast ? '快的 ' : '') + todo.length + ' 項'
  + (write ? '，區塊照樹寫回' : ''));
const failed = [];
const t0 = Date.now();
for (const item of todo) {
  console.log('▸ ' + item.name);
  const s0 = Date.now();
  let res;
  try {
    res = item.run();
  } catch (err) {
    res = { ok: false, note: '檢查本身丟了例外', detail: linesOf(String(err && err.stack ? err.stack : err)) };
  }
  const sec = ((Date.now() - s0) / 1000).toFixed(1);
  console.log('  ' + (res.ok ? '✓' : '✗') + ' ' + sec + ' 秒' + (res.note ? '　' + res.note : ''));
  for (const line of res.info || []) console.log('    ' + line);
  if (!res.ok) {
    failed.push(item.name);
    for (const line of res.detail.slice(0, SHOWN)) console.log('    ' + line);
    if (res.detail.length > SHOWN) console.log('    …共 ' + res.detail.length + ' 行');
  }
}
const total = ((Date.now() - t0) / 1000).toFixed(1);
const skipped = fast ? '；--fast 沒跑：' + ITEMS.filter((item) => !item.fast).map((item) => item.name).join('、') : '';
if (failed.length) console.log('✗ 沒過 ' + failed.length + ' 項：' + failed.join('、') + '（共 ' + total + ' 秒）');
else console.log('✓ ' + todo.length + ' 項都過了（共 ' + total + ' 秒）' + skipped);
process.exitCode = failed.length ? 1 : 0;
