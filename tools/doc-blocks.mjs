#!/usr/bin/env node
/*
 * 文件裡產的區塊： node tools/doc-blocks.mjs [--write]
 *   一鍵檢查（tools/check.mjs）叫的就是這一支：「快的區塊與衝突記號」那一項比快的區塊（npm run check -- --fast 也跑），
 *   「慢的區塊」那一項在完整那一次比慢的區塊；--write 把比換成寫。單獨跑這一支只比快的區塊與整份產的檔，exit code 0／1，旗標打錯 2。
 *
 * 文件裡數得出來、量得出來的數，手寫的會鏽：加了一支檔、多了一則內容、多了一條測試、動了模擬，沒有人記得回去改那一句。
 * 這種數由這一支產，整段寫進文件。區塊前後各一行 HTML 註解，畫出來看不到，記號各自一行：
 *
 *   開頭  <!-- gen:名字 -->
 *   結尾  <!-- /gen:名字 -->
 *
 * 區塊分兩種，BLOCKS 裡帶 slow 的是慢的：
 *   快的  一秒上下數得出來：每一次都比，--fast 也比。數的地方有四種：
 *         檔案系統（幾個模組、幾支測試檔），在這一支的行程裡數；
 *         測試檔的檔頭（哪一支在檢查：「規矩「名」：」那一行），在這一支的行程裡讀（下面「哪一支在檢查」那一段）；
 *         內容的個數（各池幾則、registry.mjs 併完前後、帶 after／until／decide 的、換字的表幾張、
 *         小事件與金框畫出來的版面、傳奇人物頁幾行幾字、--audit 取樣的業界動態幾則幾行），載入 src/ 的模組去數，
 *         在另開的子行程裡數（下面「內容的個數」那一段）；
 *         README「玩法」那一節的一幀第一季的畫面，tools/first-quarter.mjs 在它自己另開的子行程裡畫
 *   慢的  要跑過三層測試或模擬才量得到（三層條數、棘輪的實測、44 欄超寬的行、平衡三段、說明梯子的登場 cap）：只在完整那一次比。
 *         量的是一鍵檢查：測試那一項跑三層時順便收條數、棘輪與平衡三段（balance.test.mjs 跑的那三段），慢的區塊那一項跑
 *         tools/debut.mjs 與 --audit --cols 46，量到的交給 docBlocks({ slow })。這一支自己不跑模擬、不跑測試
 *
 * 整份產的檔在 FILES：不能夾記號、整份由這一支產的。那一幀第一季的畫面的圖（docs/first-quarter.svg）是快的；平衡的區間
 * 記下來的界（test/regression/balance-bands.json）帶 slow，是慢的。跟快的、慢的區塊一起比、一起寫回：比的時候跟產出來的差一個
 * 位元組就不過，印第一個不一樣的是第幾行；寫回整份換掉。
 *
 * 核數的句子在 SENTENCES：文件裡手寫、寫著樹上數得到的數的那幾句（README 圖底下那一句）。字是人寫的，這一支不產、
 * 不寫回，只核那一句寫的數與引的字跟樹上的對不對得上：跟快的區塊一起核，對不上就不過，印那一句寫的與現在是多少，
 * --write 也照樣不過（等人照訊息改那一句）。
 *
 * 中間那一段整段由這一支產。只比對：跟產出來的不一樣就不過，印哪一份文件、第幾行、哪一塊、哪幾行不一樣；
 * 寫回：整段換掉，同一套流程只是把「比」換成「寫」。兩種跑法都先檢查下面幾件，有一件就不過、一個檔都不寫：
 *   區塊外面有合併衝突的記號（<<<<<<< ======= >>>>>>> ||||||| 開頭的行）：重產換不掉，要手清
 *   記號不成對：開了沒關、關了沒開、頭尾的名字對不上、一塊開在另一塊裡面；長得像記號卻不是自己一行的
 *   名字不在 BLOCKS 裡、同一塊出現兩次、放錯文件，或是 BLOCKS 裡的一塊在文件裡找不到
 * 區塊裡面的衝突記號不在這幾件裡：只比對會不一樣，寫回整段換掉。量不到的那一塊（內容的個數數不出來、慢的沒量到）不比、不寫，這一次不過。
 *
 * 每一塊產什麼、放在哪一份文件，在 BLOCKS；整份產的檔在 FILES；核數的句子在 SENTENCES；內容的個數產哪幾筆，在 COUNTS。
 * 匯出的 testNames 是讀測試名的那一套，
 * 數名字的測試也叫它。這一支自己的行程不載入 src/，
 * 不落暫存檔；檔案照名字排，同一棵樹、同一組量到的數，每次產的一樣。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classify } from './classify.mjs';
import { SVG_FILE, firstQuarter, sentenceGaps } from './first-quarter.mjs';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
const LF = String.fromCharCode(10);
const DOCS = ['MAINTENANCE.md', 'ADDING-CONTENT.md', 'README.md'];
const LAYERS = ['unit', 'contract', 'regression'];
const SHOWN = 3;   // 一塊不一樣的時候，印幾行「文件寫的」對「該是」
const COUNT_TIMEOUT = 60000;   // 數內容的子行程最多跑幾毫秒：載入卡住的模組不讓整個檢查跟著卡

const OPEN = /^<!-- gen:([a-z0-9-]+) -->$/;
const CLOSE = /^<!-- \/gen:([a-z0-9-]+) -->$/;
const LOOKS = /<!--\s*\/?gen:/;
const CONFLICT = /^(<{7}|={7}|>{7}|\|{7})( |$)/;

/* 一個資料夾底下的每一個檔，相對路徑、正斜線，照名字排（JavaScript 的字串比較，比 UTF-16 碼元，跟作業系統與語系無關） */
function filesUnder(dir) {
  const out = [];
  const walk = (rel) => {
    const ents = fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const ent of ents) {
      const sub = rel ? rel + '/' + ent.name : ent.name;
      if (ent.isDirectory()) walk(sub);
      else if (ent.isFile()) out.push(sub);
    }
  };
  walk('');
  return out;
}
const mjsUnder = (name) => filesUnder(path.join(ROOT, name)).filter((file) => file.endsWith('.mjs'));
const code = (text) => '`' + text + '`';

/* ── 快的區塊：檔案系統 ── */

/* src/、test/、tools/ 各有幾個 .mjs、怎麼分。行數不產：每一筆都會變，要看就跑 wc */
function tree() {
  const src = mjsUnder('src');
  const dirs = [...new Set(src.filter((file) => file.includes('/')).map((file) => file.split('/')[0]))];
  const srcSplit = ['平放 ' + src.filter((file) => !file.includes('/')).length,
    ...dirs.map((dir) => code(dir + '/') + ' ' + src.filter((file) => file.startsWith(dir + '/')).length)];
  const test = mjsUnder('test');
  const layerOf = (file) => LAYERS.find((layer) => file.startsWith(layer + '/') && file.split('/').length === 2
    && file.endsWith('.test.mjs'));
  const rest = test.filter((file) => !layerOf(file));
  const testSplit = '測試檔 ' + LAYERS.map((layer) => code(layer + '/') + ' '
    + test.filter((file) => layerOf(file) === layer).length).join(' · ')
    + (rest.length ? '；其餘 ' + rest.map(code).join('、') : '');
  const tools = mjsUnder('tools').map((file) => file.replace(/\.mjs$/, '')).sort();
  return [
    '| 資料夾 | 幾個 | 怎麼分 |',
    '|---|---:|---|',
    '| `src/` | ' + src.length + ' 個模組 | ' + srcSplit.join(' · ') + ' |',
    '| `test/` | ' + test.length + ' 個檔 | ' + testSplit + ' |',
    '| `tools/` | ' + tools.length + ' 支 | ' + tools.map(code).join(' · ') + ' |',
  ];
}

/* ── 快的區塊：哪一支在檢查（從測試檔的檔頭抽） ── */

/*
 * 測試名：每一個 test(、it( 與 describe( 第一個引數裡直接寫的字串（不算括號更深一層裡的），照字面接起來，
 * 回傳 [{ call, name, line }]。找呼叫與讀字串都走 classify：骨架上的 test( 才算，字串的字元照原始碼取。
 * 迴圈組出來的名字照字面算（樣板字串的內插整段當字串，classify 不是 parser）。
 * test/contract/test-names.test.mjs 數名字、section-refs.test.mjs 核代號也叫這一支：抽表、數名字與核代號是同一套讀法
 */
export function testNames(src) {
  const { code, kind } = classify(src);
  const out = [];
  let line = 1;
  let seen = 0;
  for (const m of code.matchAll(/(?<![\w$.])(test|it|describe)\(/g)) {
    for (; seen < m.index; seen++) if (src[seen] === LF) line++;
    let depth = 0;
    let name = '';
    for (let i = m.index + m[0].length; i < src.length; i++) {
      if (kind[i] === 's') {
        if (!depth) name += src[i];
        continue;
      }
      if (kind[i] !== 'c') continue;
      const ch = src[i];
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') {
        if (!depth) break;
        depth--;
      } else if (ch === ',' && !depth) break;
    }
    out.push({ call: m[1], name, line });
  }
  return out;
}

/*
 * 一條規矩的家在自己的檔頭寫一行；別處也檢查它的，在自己的檔頭寫一行（寫法在 MAINTENANCE 的『檢查與測試』測試那一段）：
 *   規矩「名」：這一支是家，檢查它的是 DR1～DR6。
 *   規矩「名」：這一支是家，整支都檢查它。
 *   規矩「名」：家在 debt-before-reveal.test.mjs，這一支檢查它的是 B2（為什麼在這裡，一句）。
 * 程式只比對得到這三種，照規矩名聚成一張表；括號裡是給人讀的說明，照抄進表。「整支都檢查它」是家裡每一條都檢查這一條規矩、
 * 不一條一條點代號（棘輪不編號，點不到），表上寫「整支」。每一頁都要符合的性質（寬度、行數）沒有家，不寫這一行。
 * 註解裡一行的開頭是「規矩「」就要是這三種之一：形狀不對、寫在檔頭以外（第一個 test( 或 describe( 之後）、
 * 點的代號在那一支的測試名裡找不到、寫「整支都檢查它」的那一支一條測試都沒有、家那一支不在或沒寫它是家、
 * 一條規矩兩個家，這一塊都不產，訊息印出是哪一支第幾行。
 * 只分類原始碼裡有「規矩「」這幾個字的檔：其餘的檔不分類，這一塊才在一秒內產得出來
 */
const RULE_HOME = /^規矩「([^「」]+)」：這一支是家，檢查它的是 ([^（）。]+?)(（[^（）]*）)?。$/;
const RULE_WHOLE = /^規矩「([^「」]+)」：這一支是家，整支都檢查它。$/;
const RULE_AWAY = /^規矩「([^「」]+)」：家在 ([a-z0-9][a-z0-9-]*)\.test\.mjs，這一支檢查它的是 ([^（）。]+?)(（[^（）]*）)?。$/;
const TAG = /^([A-Z]+)([0-9]+)([a-z]?)$/;
const RULE_FORM = '「規矩「名」：這一支是家，檢查它的是 代號。」、「規矩「名」：這一支是家，整支都檢查它。」'
  + '或「規矩「名」：家在 檔名.test.mjs，這一支檢查它的是 代號（說明）。」';

/* 「DR1～DR6」「B2、GB3」攤成代號的陣列；格式不對回 null */
function tagsOf(list) {
  const out = [];
  for (const part of list.split('、').map((one) => one.trim())) {
    const ends = part.split('～');
    if (ends.length === 1 && TAG.test(part)) out.push(part);
    else if (ends.length === 2 && TAG.test(ends[0]) && TAG.test(ends[1])) {
      const [a, b] = ends.map((one) => TAG.exec(one));
      if (a[1] !== b[1] || a[3] || b[3] || +a[2] >= +b[2]) return null;
      for (let n = +a[2]; n <= +b[2]; n++) out.push(a[1] + n);
    } else return null;
  }
  return out;
}

/* 一支測試檔：它的測試名，與註解裡開頭是「規矩「」的每一行 { line, text, header }；header 是它在不在檔頭 */
function ruleLinesOf(src) {
  const { kind } = classify(src);
  const names = testNames(src);
  const first = names.length ? names[0].line : Infinity;
  const found = [];
  let at = 0;
  src.split(LF).forEach((raw, i) => {
    let text = '';
    for (let k = 0; k < raw.length; k++) text += kind[at + k] === 'm' ? raw[k] : ' ';
    at += raw.length + 1;
    const bare = text.replace(/^\s*(?:\/\/+|\/\*+|\*+)?\s*/, '').replace(/\s*(?:\*\/)?\s*$/, '');
    if (bare.startsWith('規矩「')) found.push({ line: i + 1, text: bare, header: i + 1 < first });
  });
  return { names, found };
}

/* 哪一支在檢查：每一條規矩一列，家與別處（照檔名排）。有一處不對就整塊不產 */
function rules() {
  const files = mjsUnder('test').filter((file) => file.endsWith('.test.mjs'));
  const byBase = Object.create(null);
  for (const file of files) {
    const base = path.basename(file, '.test.mjs');
    (byBase[base] = byBase[base] || []).push(file);
  }
  const read = Object.create(null);
  for (const file of files) {
    const src = fs.readFileSync(path.join(ROOT, 'test', file), 'utf8');
    if (src.includes('規矩「')) read[file] = ruleLinesOf(src);
  }
  const bad = [];
  const rows = new Map();
  const has = (file, tag) => read[file].names.some(({ name }) => name === tag || name.startsWith(tag + ' '));
  for (const file of Object.keys(read).sort()) {
    for (const one of read[file].found) {
      const where = 'test/' + file + ':' + one.line + '  ';
      const whole = RULE_WHOLE.exec(one.text);
      const home = whole || RULE_HOME.exec(one.text);
      const away = home ? null : RULE_AWAY.exec(one.text);
      if (!home && !away) {
        bad.push(where + '「' + one.text.slice(0, 60) + '」形狀不對：只能寫 ' + RULE_FORM);
        continue;
      }
      const name = home ? home[1] : away[1];
      if (!one.header) {
        bad.push(where + '規矩「' + name + '」那一行寫在檔頭以外：要寫在第一個 test( 或 describe( 之前');
        continue;
      }
      const list = whole ? '整支' : home ? home[2] : away[3];
      if (whole) {
        if (!read[file].names.some(({ call }) => call !== 'describe')) {
          bad.push(where + '規矩「' + name + '」寫整支都檢查它，這一支卻一條測試都沒有');
        }
      } else {
        const tags = tagsOf(list);
        if (!tags) {
          bad.push(where + '代號「' + list + '」格式不對：一個代號是大寫字母接數字（可以再接一個小寫字母），幾個用「、」接，一段寫成 DR1～DR6');
          continue;
        }
        const miss = tags.filter((tag) => !has(file, tag));
        if (miss.length) bad.push(where + '規矩「' + name + '」點的 ' + miss.join('、') + ' 在這一支的測試名裡找不到（名字要以「代號 」開頭）');
      }
      const row = rows.get(name) || { homes: [], aways: [] };
      rows.set(name, row);
      const entry = { file, list, note: (home ? home[3] : away[4]) || '', where };
      if (home) row.homes.push(entry);
      else {
        const target = byBase[away[2]] || [];
        if (target.length !== 1) bad.push(where + '家在 ' + away[2] + '.test.mjs：test/ 底下' + (target.length ? '有 ' + target.length + ' 支同名的' : '沒有這一支'));
        else entry.home = target[0];
        row.aways.push(entry);
      }
    }
  }
  for (const [name, row] of rows) {
    const homes = row.homes.map((one) => one.file);
    if (homes.length > 1) bad.push('規矩「' + name + '」寫了 ' + homes.length + ' 個家：' + homes.map((file) => 'test/' + file).join('、') + '（一條規矩一個家）');
    for (const one of row.aways) {
      if (one.home && !homes.includes(one.home)) {
        bad.push(one.where + '規矩「' + name + '」寫家在 test/' + one.home + '，那一支的檔頭沒有「規矩「' + name + '」：這一支是家…」那一行');
      }
    }
  }
  if (bad.length) throw new Error('測試檔頭的規矩那一行有 ' + bad.length + ' 處不對：' + bad.join('；'));
  if (!rows.size) return ['還沒有一支測試檔在檔頭寫「規矩「名」：」那一行。'];
  const cell = (one) => code(one.file.replace(/\.test\.mjs$/, '')) + ' ' + one.list + one.note;
  const byFile = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  return [
    '| 規矩 | 家 | 別處也檢查它的 |',
    '|---|---|---|',
    ...[...rows.keys()].sort().map((name) => {
      const row = rows.get(name);
      const aways = row.aways.slice().sort(byFile).map(cell);
      return '| ' + name + ' | ' + cell(row.homes[0]) + ' | ' + (aways.length ? aways.join(' · ') : '—') + ' |';
    }),
  ];
}

/* ── 快的區塊：內容的個數 ──
 * 載入 src/ 的模組去數，不掃原始碼：數的就是遊戲跑起來讀到的那一份。載入模組會跑它們頂層的東西，
 * 所以在另開的子行程裡數（node tools/doc-blocks.mjs --count，這一支叫自己），這一支與叫它的一鍵檢查自己的行程不載入。
 * 子行程只 import src/ 底下的模組，不 import agi-race.mjs（那一支一載入就開遊戲）；照順序三步：
 *   一、registry.mjs 之前：載入每一列 file 那個模組，數 own（這一檔裡幾則）
 *   二、載入 registry.mjs（它把擴充的內容併進主資料），數 merged（併完幾則）
 *   三、src/ 底下每一個模組都載入，數 count（換字的表、帶 decide／until／after 的、考據、氛圍新聞分格、版面、人物頁、業界動態取樣）
 * src/ 有一個模組載不起來（語法錯、import 的名字不見了、頂層丟錯），內容的個數全部不比：缺了那一個，別的數也可能是殘的。
 * 一列數不出來（匯出的名字不見了、形狀不對、數到的不是數），那一列所在的那一塊不比。兩種都印出是哪一個模組或哪一列。
 * 子行程印的只准是那一份 JSON：多印了字、exit code 不是 0、超過 COUNT_TIMEOUT，內容的個數全部不比。
 */

/* 讀一個匯出：沒有這個名字、或形狀不對，丟錯並印出是哪一個模組的哪一個名字 */
function exported(mod, file, name, shape) {
  if (!Object.hasOwn(mod, name)) throw new Error('src/' + file + ' 沒有匯出 ' + name);
  const value = mod[name];
  const isTable = value !== null && typeof value === 'object' && !Array.isArray(value);
  if (shape === 'array' && !Array.isArray(value)) throw new Error('src/' + file + ' 的 ' + name + ' 不是陣列');
  if (shape === 'table' && !isTable) throw new Error('src/' + file + ' 的 ' + name + ' 不是以鍵查的表');
  return value;
}
/* 幾則：陣列看長度、以鍵查的表看鍵數、分三級的看 1～3 每一級的長度（optional：那一級沒有就是 0，跟 registry.mjs 併的寫法一樣） */
const len = (file, name) => (at) => exported(at.load(file), file, name, 'array').length;
const size = (file, name) => (at) => Object.keys(exported(at.load(file), file, name, 'table')).length;
const optsOf = (file, name) => (at) => exported(at.load(file), file, name, 'array')
  .reduce((sum, one) => sum + (one && Array.isArray(one.opts) ? one.opts.length : 0), 0);
const tiers = (file, name, optional = false) => (at) => {
  const table = exported(at.load(file), file, name, 'table');
  return [1, 2, 3].map((tier) => {
    if (Array.isArray(table[tier])) return table[tier].length;
    if (optional && table[tier] === undefined) return 0;
    throw new Error('src/' + file + ' 的 ' + name + '[' + tier + '] 不是陣列');
  });
};
/* 小事件與連鎖（registry.mjs 併完的 MINOR 與 CHAINS）：check-echoes 與 inPool 讀的就是這兩池 */
const echoPool = (at) => [...exported(at.load('events/event-pack-1.mjs'), 'events/event-pack-1.mjs', 'MINOR', 'array'),
  ...exported(at.load('events/event-pack-1.mjs'), 'events/event-pack-1.mjs', 'CHAINS', 'array')];

/* 換字的表：src/ 每一個模組匯出的 *_ORIGIN_WORDS，回傳「模組（不帶 .mjs）」，照模組的路徑排 */
function originTables(at) {
  const out = [];
  for (const [file, mod] of at.all()) {
    for (const name of Object.keys(mod).sort()) if (name.endsWith('_ORIGIN_WORDS')) out.push(file.replace(/\.mjs$/, ''));
  }
  if (!out.length) throw new Error('src/ 沒有一個模組匯出 *_ORIGIN_WORDS');
  return out;
}
/* 帶某個鍵的物件有幾個：從 src/ 每一個模組的匯出往下走陣列與一般物件（函式不進去、同一個物件只算一次）。
   registry.mjs 併完之後走：擴充包的選項經 MINOR 與各池都走得到，同一個物件不重算 */
function objectsWith(key) {
  return (at) => {
    const seen = new Set();
    let found = 0;
    const visit = (value) => {
      if (value === null || typeof value !== 'object' || seen.has(value)) return;
      seen.add(value);
      if (!Array.isArray(value) && Object.hasOwn(value, key)) found++;
      for (const name of Object.keys(value)) visit(value[name]);
    };
    for (const [, mod] of at.all()) for (const name of Object.keys(mod)) visit(mod[name]);
    return found;
  };
}
/* 帶 decide 的金框與後續（併完的 HISTORICS 與 CHAIN_FOLLOWUPS）：金框是它的 id，後續是它在 CHAIN_FOLLOWUPS 的鍵 */
function decideIds(at) {
  const hist = exported(at.load('historics/historics-1.mjs'), 'historics/historics-1.mjs', 'HISTORICS', 'array');
  const fol = exported(at.load('events/followups.mjs'), 'events/followups.mjs', 'CHAIN_FOLLOWUPS', 'table');
  const ids = [...hist.filter((one) => one && one.decide).map((one) => String(one.id)),
    ...Object.keys(fol).filter((key) => fol[key] && fol[key].decide)];
  return ids.sort();
}
/* 考據：併完的 REFS 每一個大類底下幾類（g.s 等於 SHELVES 那一類的 name） */
function shelves(at) {
  const mod = at.load('refs.mjs');
  const refs = exported(mod, 'refs.mjs', 'REFS', 'array');
  return exported(mod, 'refs.mjs', 'SHELVES', 'array').map((shelf) => [String(shelf.name),
    refs.filter((group) => group.s === shelf.name).length]);
}

/* 氛圍新聞分格：照位置數。讀開局的那幾則照一格一組接在 FLAVOR 最後（ADDING-CONTENT.md 的『業界動態』）；
   從最後一則往前，連著只在同一格抽得到的算一組。一則只在哪一格抽得到，用它的 when 在探針狀態上判：
   同一組民意、對齊與台北的期數下，換一個開局抽不抽得到會變的，就是讀開局的，抽得到的那一格就是它的格。
   讀開局的一則不在最後那幾組裡、或兩格以上都抽得到，不產（這一列數不出來），免得那一句安靜地變成假的 */
const ORIGIN_NAME = { garage: '車庫那一格', taipei: '台北那一格', hangzhou: '開源那一格', defense: '國防部那一格' };
const PROBE = { cap: 100, mood: [0, 50, 100], align: [0, 50, 100], taipeiPhase: [0, 1] };
function flavorGroups(at) {
  const st = at.load('state.mjs');
  const make = exported(st, 'state.mjs', 'newGame', null);
  const byKey = exported(st, 'state.mjs', 'COMPANY_BY_KEY', 'table');
  const diff = exported(st, 'state.mjs', 'DIFFS', 'table').normal;
  const flavor = exported(at.load('events/event-pack-1.mjs'), 'events/event-pack-1.mjs', 'FLAVOR', 'array');
  const keys = Object.keys(byKey);
  const probes = [];
  for (const mood of PROBE.mood) {
    for (const align of PROBE.align) {
      for (const taipeiPhase of PROBE.taipeiPhase) {
        probes.push(keys.map((key) => Object.assign(make(byKey[key], diff), { cap: PROBE.cap, mood, align, taipeiPhase })));
      }
    }
  }
  const kindOf = (entry, i) => {
    if (typeof entry.when !== 'function') return null;
    const draws = new Set();
    let reads = false;
    for (const group of probes) {
      const got = group.map((state) => Boolean(entry.when(state)));
      if (got.some((one) => one !== got[0])) reads = true;
      got.forEach((one, k) => { if (one) draws.add(keys[k]); });
    }
    if (!reads) return null;
    if (draws.size !== 1 || !ORIGIN_NAME[[...draws][0]]) {
      throw new Error('FLAVOR 第 ' + (i + 1) + ' 則讀開局，抽得到的是「' + ([...draws].join('、') || '哪一格都抽不到')
        + '」：這一列要的是只在一格抽得到的');
    }
    return [...draws][0];
  };
  const kinds = flavor.map(kindOf);
  const groups = [];
  let at0 = kinds.length;
  while (at0 > 0 && kinds[at0 - 1]) {
    const key = kinds[at0 - 1];
    let n = 0;
    while (at0 > 0 && kinds[at0 - 1] === key) { at0--; n++; }
    if (groups.some(([seen]) => seen === key)) {
      throw new Error('FLAVOR 只在' + ORIGIN_NAME[key] + '抽得到的那幾則分成了不連著的兩組：一格一組接在最後');
    }
    groups.unshift([key, n]);
  }
  const stray = kinds.slice(0, at0).findIndex(Boolean);
  if (stray >= 0) {
    throw new Error('FLAVOR 第 ' + (stray + 1) + ' 則只在' + ORIGIN_NAME[kinds[stray]] + '抽得到，卻不在最後那幾組裡：讀開局的照一格一組接在最後');
  }
  return groups;
}

/* 一格的數：一個數、分級的「4 / 5 / 5」、列出來的名字 */
const show = (value) => (Array.isArray(value) ? value.join(' / ') : String(value));

/*
 * ADDING-CONTENT『文風』量出來的版面：小事件（registry.mjs 併完的 MINOR）與金框（併完的 HISTORICS）
 * 照探針畫出內文、標題、選項與考據行，量顯示寬度。探針是車庫那一格、一般難度的新局，蓋上 LAYOUT_PROBE；
 * 寫成函式的 b／body／t／title／ref 照它解開（內文走 screens.mjs 的 bodyOf）。量法寫在 ADDING-CONTENT
 * 那一塊底下的表，這裡跟那一張一致：中位與 p10／p90 線性內插後四捨五入；小事件「內文 N 行」是每一則
 * bodyOf 回的行數（含空行），「每行 N 欄」是所有非空行合起來；金框「空行 N 行」是每一則空行數的中位；
 * 考據行的分母是小事件加金框；帶數字、以「你」開頭、帶問號數的是兩種非空的內文行合起來
 */
const LAYOUT_PROBE = { cap: 40, align: 40 * 0.86, compute: 34 + 40, talent: 62 + 40 / 3, money: 4e4,
  lastRevenue: 3e3, revQ: 3e3, trust: 62, mood: 48, reg: 44, stage: 3, turn: 20, debt: 30, incidents: 2 };
/* 帶數字：ASCII 數字，或這幾個中文數字（不含「兩」，它多半是「兩個人」不是數量） */
const DIGIT = /[0-9〇一二三四五六七八九十百千萬億兆]/;
function quantile(values, p) {
  const sorted = values.slice().sort((a, b) => a - b);
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  return Math.round(sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo));
}
function layoutLines(at) {
  const displayWidth = exported(at.load('core/util.mjs'), 'core/util.mjs', 'displayWidth', null);
  const bodyOf = exported(at.load('screens.mjs'), 'screens.mjs', 'bodyOf', null);
  const st = at.load('state.mjs');
  const company = exported(st, 'state.mjs', 'COMPANY_BY_KEY', 'table').garage;
  const fresh = exported(st, 'state.mjs', 'newGame', null)(company, exported(st, 'state.mjs', 'DIFFS', 'table').normal);
  const state = Object.assign(fresh, LAYOUT_PROBE);
  const text = (value) => String((typeof value === 'function' ? value(state, {}) : value) || '');
  const drawn = (one, body, title) => ({ body: bodyOf(body, state, {}).map(String), opts: one.opts || [],
    title: text(title), ref: one.ref ? text(one.ref) : '' });
  const minor = exported(at.load('events/event-pack-1.mjs'), 'events/event-pack-1.mjs', 'MINOR', 'array')
    .map((one) => drawn(one, one.b, one.t));
  const gold = exported(at.load('historics/historics-1.mjs'), 'historics/historics-1.mjs', 'HISTORICS', 'array')
    .map((one) => drawn(one, one.body ?? one.b, one.title ?? one.t));
  if (!minor.length || !gold.length) throw new Error('小事件或金框一則都沒有');
  const filled = (one) => one.body.filter((line) => line.trim() !== '');
  const blank = (one) => one.body.length - filled(one).length;
  const mid = (values) => quantile(values, 0.5);
  const p90 = (values) => quantile(values, 0.9);
  const wide = (values) => values.map((one) => displayWidth(one));
  const all = [...minor, ...gold];
  const lines = all.flatMap(filled);
  const pct = (test) => (100 * lines.filter((line) => test.test(line)).length / lines.length).toFixed(1) + '%';
  const opts = minor.flatMap((one) => one.opts);
  const labels = wide(opts.map((one) => text(one.label)));
  const tags = wide(opts.filter((one) => one.tag).map((one) => text(one.tag)));
  const minorW = wide(minor.flatMap(filled));
  const goldW = wide(gold.flatMap(filled));
  const rows = minor.map((one) => one.body.length);
  const goldRows = gold.map((one) => one.body.length);
  const minorT = wide(minor.map((one) => one.title));
  const goldT = wide(gold.map((one) => one.title));
  const refs = all.filter((one) => one.ref);
  const pad = ' '.repeat(19);
  return [
    '母體 ' + all.length + ' 個事件 · ' + lines.length + ' 行內文（不算空行）；帶數字的行 ' + pct(DIGIT)
      + '、以「你」開頭 ' + pct(/^\s*你/) + '、帶問號 ' + pct(/[？?]/),
    '小事件（' + minor.length + ' 個）   內文 ' + mid(rows) + ' 行（p90 ' + p90(rows) + '，含空行），'
      + minor.filter(blank).length + '/' + minor.length + ' 則帶空行   每行 ' + mid(minorW)
      + ' 欄（p90 ' + p90(minorW) + '）',
    pad + '選項一律 3 個，' + minor.filter((one) => one.opts.length === 3).length + '/' + minor.length + ' 都有，而且 '
      + opts.filter((one) => one.tag).length + '/' + opts.length + ' 個選項都有 tag',
    pad + 'label 中位 ' + mid(labels) + ' 欄（最大 ' + Math.max(...labels) + '）· tag 中位 ' + mid(tags)
      + ' 欄（p90 ' + p90(tags) + '）',
    '金框（' + gold.length + ' 個）      內文 ' + mid(goldRows) + ' 行（p10 ' + quantile(goldRows, 0.1)
      + ' · p90 ' + p90(goldRows) + '），空行 ' + mid(gold.map(blank)) + ' 行   每行 ' + mid(goldW)
      + ' 欄（p90 ' + p90(goldW) + '）',
    pad + '不給選項（' + gold.filter((one) => one.opts.length).length + '/' + gold.length + '）',
    '標題               小事件中位 ' + mid(minorT) + ' 欄（p90 ' + p90(minorT) + '）· 金框中位 ' + mid(goldT)
      + ' 欄（p90 ' + p90(goldT) + '）',
    '考據行             ' + refs.length + '/' + all.length + ' = ' + (100 * refs.length / all.length).toFixed(1)
      + '% 的事件有，中位 ' + mid(wide(refs.map((one) => one.ref))) + ' 欄',
  ];
}

/* 傳奇人物頁有多長：併完的 LEGENDS，一位的行數是 body 加 after 的項數，字數是兩份接起來的字元數。
   Jeff Dean 一列，其餘每一位併成一列（幾位、行數與字數各自的最小～最大） */
const DEAN = 'jdean';
const legendList = (at) => exported(at.load('legends/legends.mjs'), 'legends/legends.mjs', 'LEGENDS', 'array');
function legendPage(one) {
  if (!Array.isArray(one.body) || !Array.isArray(one.after)) {
    throw new Error('LEGENDS 的 ' + one.id + ' 的 body 或 after 不是陣列：行數數不出來');
  }
  const lines = [...one.body, ...one.after].map(String);
  return [lines.length, lines.join('').length];
}
function deanPage(at) {
  const one = legendList(at).find((legend) => legend && legend.id === DEAN);
  if (!one) throw new Error('LEGENDS 裡沒有 ' + DEAN);
  return legendPage(one);
}
function otherPages(at) {
  const pages = legendList(at).filter((legend) => legend && legend.id !== DEAN).map(legendPage);
  if (!pages.length) throw new Error('LEGENDS 裡除了 ' + DEAN + ' 沒有別人');
  const rows = pages.map(([n]) => n);
  const chars = pages.map(([, n]) => n);
  return [pages.length, Math.min(...rows), Math.max(...rows), Math.min(...chars), Math.max(...chars)];
}

/* --audit 取樣的業界動態：audit.mjs 的 collectNews()（它自己先上種子、跑完還原，每次一樣）收到幾則，
   照 --audit 的畫法（screens.mjs 的 newsRows，寬是版面寬減 8）在 NEWS_COLS 欄的版面畫成幾行 */
const NEWS_COLS = 74;
function newsSample(at) {
  const collect = exported(at.load('audit.mjs'), 'audit.mjs', 'collectNews', null);
  const newsRows = exported(at.load('screens.mjs'), 'screens.mjs', 'newsRows', null);
  const rows = collect();
  return [rows.length, rows.reduce((sum, one) => sum + newsRows(one.text, NEWS_COLS - 8).length, 0)];
}

/*
 * 內容的個數產哪幾筆：一筆一列。改判某一筆只動那一列：拿掉那一列就不產，加一列就進它的 block（那一塊照列的順序排）。
 *   id      這一列的名字（訊息寫的就是它）
 *   block   放在哪一塊（BLOCKS 的名字）
 *   池的列  file 是 src/ 底下的模組；own 在 registry.mjs 之前數、merged 在它之後數；into 是 registry.mjs 把它併進哪一個池
 *   其餘    count 在三步都載入之後數；kind 是數到的形狀（n 一個數、ns 幾個數、names 幾個名字、pairs 名字配數、
 *           lines 幾行字）；row 把數到的排成表的一列。那一塊的列都是 lines 的，整塊是一個圍欄、照列的順序一行一行放進去
 */
const POOL = 'pool';
const COUNTS = [
  /* ADDING-CONTENT『文風』 */
  { id: '版面', block: 'layout', kind: 'lines', count: layoutLines },
  /* 『目錄』規則層 */
  { id: 'ACTIONS', block: 'rule-pools', kind: POOL, file: 'actions.mjs', own: len('actions.mjs', 'ACTIONS'),
    merged: len('actions.mjs', 'ACTIONS') },
  { id: 'ENDINGS', block: 'rule-pools', kind: POOL, file: 'endings.mjs', own: size('endings.mjs', 'ENDINGS'),
    merged: size('endings.mjs', 'ENDINGS') },
  { id: 'INCIDENTS', label: '`INCIDENTS` 三級', block: 'rule-pools', kind: POOL, file: 'incidents.mjs',
    own: tiers('incidents.mjs', 'INCIDENTS'), merged: tiers('incidents.mjs', 'INCIDENTS') },
  { id: 'MILESTONES', block: 'rule-pools', kind: POOL, file: 'milestones.mjs', own: len('milestones.mjs', 'MILESTONES') },
  { id: 'PUBLIC_EVENTS', block: 'rule-pools', kind: POOL, file: 'opinion.mjs', own: len('opinion.mjs', 'PUBLIC_EVENTS') },
  { id: 'STAGE_EVENTS', block: 'rule-pools', kind: POOL, file: 'opinion.mjs', own: len('opinion.mjs', 'STAGE_EVENTS') },
  { id: 'ROSTER', block: 'rule-pools', kind: POOL, file: 'roster.mjs', own: len('roster.mjs', 'ROSTER'),
    merged: len('roster.mjs', 'ROSTER') },
  { id: 'ROSTER_EXTRA', block: 'rule-pools', kind: POOL, file: 'roster.mjs', own: len('roster.mjs', 'ROSTER_EXTRA'),
    into: 'ROSTER' },
  /* 『目錄』內容層 */
  { id: 'MINOR', block: 'content-pools', kind: POOL, file: 'events/event-pack-1.mjs',
    own: len('events/event-pack-1.mjs', 'MINOR'), merged: len('events/event-pack-1.mjs', 'MINOR') },
  { id: 'MINOR_EXTRA2', block: 'content-pools', kind: POOL, file: 'events/event-pack-2.mjs',
    own: len('events/event-pack-2.mjs', 'MINOR_EXTRA2'), into: 'MINOR' },
  { id: 'MINOR_EXTRA3', block: 'content-pools', kind: POOL, file: 'events/event-pack-3.mjs',
    own: len('events/event-pack-3.mjs', 'MINOR_EXTRA3'), into: 'MINOR' },
  { id: 'MINOR_EXTRA4', block: 'content-pools', kind: POOL, file: 'events/event-pack-4.mjs',
    own: len('events/event-pack-4.mjs', 'MINOR_EXTRA4'), into: 'MINOR' },
  { id: 'MINOR 的選項', label: '`MINOR` 的選項（`opts`）', block: 'content-pools', kind: POOL, file: 'events/event-pack-1.mjs',
    own: optsOf('events/event-pack-1.mjs', 'MINOR'), merged: optsOf('events/event-pack-1.mjs', 'MINOR') },
  { id: 'CHAINS', block: 'content-pools', kind: POOL, file: 'events/event-pack-1.mjs',
    own: len('events/event-pack-1.mjs', 'CHAINS'), merged: len('events/event-pack-1.mjs', 'CHAINS') },
  { id: 'CHAIN_FOLLOWUPS', block: 'content-pools', kind: POOL, file: 'events/followups.mjs',
    own: size('events/followups.mjs', 'CHAIN_FOLLOWUPS'), merged: size('events/followups.mjs', 'CHAIN_FOLLOWUPS') },
  { id: 'INCIDENTS_EXTRA', label: '`INCIDENTS_EXTRA` 三級', block: 'content-pools', kind: POOL, file: 'events/incidents-extra.mjs',
    own: tiers('events/incidents-extra.mjs', 'INCIDENTS_EXTRA', true), into: 'INCIDENTS' },
  { id: 'FLAVOR', block: 'content-pools', kind: POOL, file: 'events/event-pack-1.mjs', own: len('events/event-pack-1.mjs', 'FLAVOR') },
  { id: 'FLAVOR 分格', block: 'content-pools', kind: 'pairs', count: flavorGroups,
    row: (groups) => '| `FLAVOR` 只在一格抽得到的（接在最後） | `events/event-pack-1.mjs` | '
      + (groups.length ? groups.map(([key, n]) => ORIGIN_NAME[key] + ' ' + n).join(' · ') : '沒有') + ' | — |' },
  { id: 'HISTORICS', block: 'content-pools', kind: POOL, file: 'historics/historics-1.mjs',
    own: len('historics/historics-1.mjs', 'HISTORICS'), merged: len('historics/historics-1.mjs', 'HISTORICS') },
  { id: 'HISTORICS_EXTRA', block: 'content-pools', kind: POOL, file: 'historics/historics-2.mjs',
    own: len('historics/historics-2.mjs', 'HISTORICS_EXTRA'), into: 'HISTORICS' },
  { id: 'LEGENDS', block: 'content-pools', kind: POOL, file: 'legends/legends.mjs',
    own: len('legends/legends.mjs', 'LEGENDS'), merged: len('legends/legends.mjs', 'LEGENDS') },
  { id: 'LEGENDS_EXTRA', block: 'content-pools', kind: POOL, file: 'legends/legends-extra.mjs',
    own: len('legends/legends-extra.mjs', 'LEGENDS_EXTRA'), into: 'LEGENDS' },
  { id: 'REAL_LEGENDS', block: 'content-pools', kind: POOL, file: 'legends/real-people.mjs',
    own: len('legends/real-people.mjs', 'REAL_LEGENDS'), into: 'LEGENDS' },
  /* 『目錄』開局的內容放哪裡 */
  { id: '*_ORIGIN_WORDS', block: 'origin-words', kind: 'names', count: originTables,
    row: (mods) => '| `*_ORIGIN_WORDS` | ' + mods.length + ' 張：' + mods.map(code).join(' · ') + ' |' },
  { id: 'tagBy', block: 'origin-words', kind: 'n', count: objectsWith('tagBy'),
    row: (n) => '| 帶 `tagBy` 的事件選項 | ' + n + ' 個 |' },
  { id: 'labelBy', block: 'origin-words', kind: 'n', count: objectsWith('labelBy'),
    row: (n) => '| 帶 `labelBy` 的事件選項 | ' + n + ' 個 |' },
  /* 『加一個內容池或畫面要動的手寫清單』決定型的事件 */
  { id: 'decide', block: 'decide', kind: 'names', count: decideIds,
    row: (ids) => '| 帶 `decide` 的金框與後續 | ' + ids.length + ' 則：' + ids.map(code).join('、') + ' |' },
  /* ADDING-CONTENT『小事件的資料形狀』 */
  { id: 'until', block: 'until', kind: 'n', count: (at) => echoPool(at).filter((one) => one && one.until != null).length,
    row: (n) => '| 掛 `until` 的小事件與連鎖 | ' + n + ' 則 |' },
  /* ADDING-CONTENT『讀得到玩家做過什麼』 */
  { id: 'after 的事件', block: 'echoes', kind: 'n',
    count: (at) => echoPool(at).filter((one) => one && Array.isArray(one.after) && one.after.length).length,
    row: (n) => '| 帶 `after` 的小事件與連鎖 | ' + n + ' 則 |' },
  { id: '回聲鏈', block: 'echoes', kind: 'n',
    count: (at) => echoPool(at).reduce((sum, one) => sum + (one && Array.isArray(one.after) ? one.after.length : 0), 0),
    row: (n) => '| 回聲鏈（那幾則 `after` 列的 id 合起來） | ' + n + ' 條 |' },
  /* ADDING-CONTENT『全球共管的兩種事件』 */
  { id: 'TALK_EVENTS', block: 'accord', kind: 'ns',
    count: (at) => exported(at.load('storylines/accord.mjs'), 'storylines/accord.mjs', 'TALK_EVENTS', 'array').map((one) => one.at),
    row: (ats) => '| `TALK_EVENTS` | ' + ats.length + ' 個，`at` ' + show(ats) + ' |' },
  { id: 'PACT_EVENTS', block: 'accord', kind: 'n', count: len('storylines/accord.mjs', 'PACT_EVENTS'),
    row: (n) => '| `PACT_EVENTS` | ' + n + ' 個 |' },
  { id: 'ACCORD_STAGES', block: 'accord', kind: 'ns',
    count: (at) => exported(at.load('storylines/accord.mjs'), 'storylines/accord.mjs', 'ACCORD_STAGES', 'array').map((one) => one.at),
    row: (ats) => '| `ACCORD_STAGES` | ' + ats.length + ' 場，`at` ' + show(ats) + ' |' },
  /* ADDING-CONTENT『文獻資料庫』 */
  { id: 'REFS', block: 'refs', kind: 'ns',
    count: (at) => {
      const refs = exported(at.load('refs.mjs'), 'refs.mjs', 'REFS', 'array');
      return [refs.length, refs.reduce((sum, group) => sum + (Array.isArray(group.items) ? group.items.length : 0), 0)];
    },
    row: ([groups, items]) => '| 合併之後的 `REFS`（`registry.mjs` 插進 `REF_PEOPLE`） | ' + groups + ' 組、' + items + ' 條 |' },
  { id: 'SHELVES', block: 'refs', kind: 'pairs', count: shelves,
    row: (pairs) => '| `SHELVES` 每個大類底下幾類 | '
      + pairs.map(([name, n]) => name + ' ' + n).join(' · ') + ' |' },
  /* ADDING-CONTENT『傳奇：needs + want』事蹟要寫多長 */
  { id: '人物頁 jdean', block: 'legend-pages', kind: 'ns', count: deanPage,
    row: ([rows, chars]) => '| Jeff Dean（`' + DEAN + '`）那兩頁 | ' + rows + ' 行 / ' + chars + ' 字 |' },
  { id: '人物頁 其他每一位', block: 'legend-pages', kind: 'ns', count: otherPages,
    row: ([n, lo, hi, least, most]) => '| 其他每一位（' + n + ' 位） | ' + lo + '~' + hi + ' 行 / ' + least + '~' + most + ' 字 |' },
  /* ADDING-CONTENT『業界動態』--audit 掃得到它 */
  { id: 'collectNews', block: 'news-sample', kind: 'ns', count: newsSample,
    row: ([n, rows]) => '| `--audit` 取樣的業界動態（`collectNews()`）：收到幾則、在 ' + NEWS_COLS + ' 欄畫成幾行 | '
      + n + ' 則、' + rows + ' 行 |' },
];

/* 數到的形狀對不對：不安靜地寫出 undefined、NaN 或少一級的 */
const isCount = (value) => Number.isInteger(value) && value >= 0;
const KIND_OK = {
  n: isCount,
  ns: (value) => Array.isArray(value) && value.length > 0 && value.every(isCount),
  names: (value) => Array.isArray(value) && value.every((one) => typeof one === 'string' && one !== ''),
  lines: (value) => Array.isArray(value) && value.length > 0
    && value.every((one) => typeof one === 'string' && one !== ''),
  pairs: (value) => Array.isArray(value) && value.every((one) => Array.isArray(one) && one.length === 2
    && typeof one[0] === 'string' && one[0] !== '' && isCount(one[1])),
};
const poolOk = (value) => KIND_OK.n(value) || KIND_OK.ns(value);

/* 例外的第一行，加上 stack 裡第一個 src/ 底下的檔與行號（import 不到名字、頂層丟錯的那一行；這一支自己丟的不加） */
function why(err) {
  const msg = String(err && err.message ? err.message : err).split(LF)[0];
  for (const hit of String(err && err.stack ? err.stack : '').matchAll(/file:\/\/\/[^\s)]+?\.mjs:[0-9]+/g)) {
    const rel = path.relative(ROOT, fileURLToPath(hit[0].replace(/:[0-9]+$/, ''))).split(path.sep).join('/');
    if (rel.startsWith('src/')) return msg + '（' + rel + ':' + hit[0].replace(/^.*:/, '') + '）';
  }
  return msg;
}

/* 子行程那一半：照三步載入、數，回傳 { rows: { id: { own, merged, value, error } }, loads: [載不起來的] } */
async function countContent() {
  const mods = new Map();
  const loads = [];
  const tryLoad = async (file) => {
    if (mods.has(file) || loads.some((one) => one.file === file)) return;
    try {
      mods.set(file, await import(pathToFileURL(path.join(ROOT, 'src', file)).href));
    } catch (err) {
      loads.push({ file, why: '載入 src/' + file + ' 失敗：' + why(err) });
    }
  };
  const at = {
    load: (file) => {
      if (!mods.has(file)) throw new Error('src/' + file + ' 沒有載入');
      return mods.get(file);
    },
    all: () => [...mods.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  };
  const rows = Object.create(null);
  const take = (row, key, fn, ok) => {
    const rec = rows[row.id] || (rows[row.id] = {});
    if (rec.error) return;
    try {
      const value = fn(at);
      if (!ok(value)) throw new Error('數到的不是數：' + JSON.stringify(value));
      rec[key] = value;
    } catch (err) {
      rec.error = 'COUNTS 的「' + row.id + '」' + (key === 'own' ? '（registry.mjs 之前）' : '') + '：' + why(err);
    }
  };
  for (const row of COUNTS) if (row.kind === POOL) await tryLoad(row.file);
  for (const row of COUNTS) if (row.kind === POOL && row.own) take(row, 'own', row.own, poolOk);
  await tryLoad('registry.mjs');
  for (const file of mjsUnder('src')) await tryLoad(file);
  if (!loads.length) {
    for (const row of COUNTS) {
      if (row.kind === POOL && row.merged) take(row, 'merged', row.merged, poolOk);
      if (row.kind !== POOL) take(row, 'value', row.count, KIND_OK[row.kind]);
    }
  }
  return { rows, loads: loads.map((one) => one.why) };
}

/* 這一支那一半：開子行程數，一次 docBlocks 只開一次 */
function contentCounts() {
  const r = spawnSync(process.execPath, [SELF, '--count'], {
    cwd: ROOT, encoding: 'utf8', timeout: COUNT_TIMEOUT, maxBuffer: 64 * 1024 * 1024,
  });
  const stdout = String(r.stdout || '');
  const stderr = String(r.stderr || '').trim();
  const first = (text) => text.trim().split(LF)[0].slice(0, 120);
  const fail = (text) => ({ rows: Object.create(null), loads: [text] });
  if (r.error) return fail('數內容的子行程沒跑完（' + COUNT_TIMEOUT / 1000 + ' 秒內）：' + r.error.message);
  if (r.status !== 0) return fail('數內容的子行程 exit code ' + r.status + '：' + first(stderr || stdout));
  if (stderr) return fail('載入 src/ 的時候印了東西到 stderr：「' + first(stderr) + '」（載入不准印東西）');
  try {
    return JSON.parse(stdout);
  } catch {
    return fail('載入 src/ 的時候印了東西：「' + first(stdout) + '」（子行程只准印那一份 JSON）');
  }
}

/* 一塊內容的個數：那一塊的表頭接 COUNTS 裡屬於它的每一列 */
const POOL_HEAD = ['| 池 | 在哪 | 這一檔裡 | `registry.mjs` 併完之後 |', '|---|---|---:|---:|'];
const COUNT_HEAD = ['| 數什麼 | 幾個 |', '|---|---|'];
function poolRow(row, rec) {
  const after = row.merged ? show(rec.merged) : row.into ? '併進 ' + code(row.into) : '—';
  return '| ' + (row.label || code(row.id)) + ' | ' + code(row.file) + ' | ' + (row.own ? show(rec.own) : '—') + ' | ' + after + ' |';
}
function countBlock(ctx, name) {
  const res = ctx.counts();
  if (res.loads.length) {
    const told = ctx.told;
    ctx.told = true;
    throw new Error(told ? '內容的個數數不出來（同上）' : '內容的個數數不出來：' + res.loads.join('；'));
  }
  const rows = COUNTS.filter((row) => row.block === name);
  const bad = rows.map((row) => (res.rows[row.id] ? res.rows[row.id].error : 'COUNTS 的「' + row.id + '」沒有數'))
    .filter(Boolean);
  if (bad.length) throw new Error(bad.join('；'));
  /* 整塊都是 lines 的：一個圍欄，照列的順序一行一行放進去 */
  if (rows.every((row) => row.kind === 'lines')) {
    return ['```', ...rows.flatMap((row) => res.rows[row.id].value), '```'];
  }
  const pools = rows.some((row) => row.kind === POOL);
  return [...(pools ? POOL_HEAD : COUNT_HEAD),
    ...rows.map((row) => (row.kind === POOL ? poolRow(row, res.rows[row.id]) : row.row(res.rows[row.id].value)))];
}

/* ── 慢的區塊：量到的數由一鍵檢查給，這裡只排版 ── */

/* 三層各幾條：一鍵檢查的測試那一項讀每一層 tap 的 # pass。counts 是 { unit, contract, regression } */
function testCounts(counts) {
  for (const layer of LAYERS) {
    if (!Number.isInteger(counts[layer])) throw new Error('測試那一項沒給 ' + layer + ' 的條數');
  }
  const total = LAYERS.reduce((sum, layer) => sum + counts[layer], 0);
  return [
    '| 測試 | 條數（tap 的 `# pass`） |',
    '|---|---:|',
    ...LAYERS.map((layer) => '| ' + code('test/' + layer + '/') + ' | ' + counts[layer] + ' |'),
    '| 合計（`npm test`） | ' + total + ' |',
  ];
}

/* style.test.mjs 的兩條棘輪：各用 t.diagnostic 印「棘輪「超過 120 欄的程式碼行」上限 N 實測 N」，測試那一項從 tap 收，
   鍵是引號裡的名字。棘輪不編號，名字寫的就是它數什麼，跟那兩條印的一字不差。
   這裡列的就是該收到的那幾個：少了一個（diagnostic 被拿掉或改了字）就不產，免得那一列安靜地消失 */
const RATCHETS = ['沒有緊鄰說明的頂層匯出', '超過 120 欄的程式碼行'];
function ratchets(seen) {
  const miss = RATCHETS.filter((name) => !Object.hasOwn(seen, name));
  if (miss.length) {
    throw new Error('test/contract/style.test.mjs 沒印' + miss.map((name) => '「' + name + '」').join('、')
      + '的實測（t.diagnostic 印的「棘輪「' + miss[0] + '」上限 N 實測 N」那一行；字改了也算沒印）');
  }
  return [
    '| 棘輪（`style.test.mjs`） | 上限（`BASE`） | 實測 |',
    '|---|---:|---:|',
    ...RATCHETS.map((name) => '| ' + name + ' | ' + seen[name].base + ' | ' + seen[name].now + ' |'),
  ];
}

/* 44 欄的 --audit 第一行：超寬的行有幾行 */
function audit46(wide) {
  if (!Number.isInteger(wide)) throw new Error('慢的區塊那一項沒給 --audit --cols 46 的超寬行數');
  return ['44 欄（`node agi-race.mjs --audit --cols 46`）第一行：超寬的行 ' + wide];
}

/* 平衡三段：balance.test.mjs 跑完三段印的十個數字（test/helpers.mjs 的 tenNumbers 算，跟 tools/balance.mjs --json 印的一樣；
   名字就是 JSON 的鍵），三段照 SEEDS 排 */
const TEN = ['季數', '緊繃%', '付不出訓練%', '終局能力', '終局對齊', '傳奇', 'UNITED', 'RIVAL_DOOM', 'ALIGNED', 'BANKRUPT'];
const SEEDS = [1, 301, 601];
const ENDINGS = ['UNITED', 'RIVAL_DOOM', 'ALIGNED', 'BANKRUPT'];
const GAP = '能力與對齊的落差';
/* 每一項的區間讀記下來的界（下面的 BAND_FILE），名字是 test/regression/balance.test.mjs 裡 band( 的第一個引數 */
const BAND_OF = {
  季數: '平均季數', '緊繃%': '緊繃季度佔比', '付不出訓練%': '付不出訓練的季度', 終局能力: '終局能力', 終局對齊: '終局對齊',
  傳奇: '每場傳奇人數', UNITED: 'UNITED', RIVAL_DOOM: 'RIVAL_DOOM', ALIGNED: 'ALIGNED', BANKRUPT: '破產率', [GAP]: GAP,
};
/* 平衡的區間記下來的界：一項一行 [下界, 上界]。照這一次跑測試時真的判的產，那一份 balance.test.mjs 的 BB1 對過、沒有放寬才印；
   照名字排，測試搬位置這一份不跟著變 */
const BAND_FILE = 'test/regression/balance-bands.json';
const bandFile = (judged) => '{' + LF + Object.keys(judged).sort()
  .map((name) => '  ' + JSON.stringify(name) + ': [' + judged[name].join(', ') + ']').join(',' + LF) + LF + '}' + LF;
function bands() {
  const kept = JSON.parse(fs.readFileSync(path.join(ROOT, BAND_FILE), 'utf8'));
  const out = Object.create(null);
  for (const [name, label] of Object.entries(BAND_OF)) {
    if (!Object.hasOwn(kept, label)) throw new Error(BAND_FILE + ' 沒有「' + label + '」：那一項改了名字，tools/doc-blocks.mjs 的 BAND_OF 跟著改');
    const [lo, hi] = kept[label];
    out[name] = { lo, hi, text: lo + '~' + hi };
  }
  return out;
}

/* 顯示寬度：中文字佔兩欄（這幾個標籤只有 ASCII 與中文） */
const width = (text) => [...text].reduce((sum, ch) => sum + (ch.codePointAt(0) > 0x2e7f ? 2 : 1), 0);
const right = (text, cols) => ' '.repeat(Math.max(0, cols - width(text))) + text;
const two = (value) => value.toFixed(2);
/* 離界：在區間裡回 [離哪一邊, 多遠]；出了區間回 [出了哪一邊, 出了多少, true] */
function edge(value, band) {
  if (value < band.lo) return ['下界', band.lo - value, true];
  if (value > band.hi) return ['上界', value - band.hi, true];
  return value - band.lo <= band.hi - value ? ['下界', value - band.lo, false] : ['上界', band.hi - value, false];
}
const edgeText = ([side, gap, out]) => (out ? '出了' + side + ' ' : side + ' ') + two(gap);

function balance(segs) {
  if (!Array.isArray(segs) || segs.length !== SEEDS.length) throw new Error('慢的區塊那一項沒給三段的 JSON');
  segs.forEach((seg, i) => {
    if (!seg || seg.seed !== SEEDS[i] || seg.n !== 300) throw new Error('第 ' + (i + 1) + ' 段不是種子 ' + SEEDS[i] + '、300 場');
    for (const key of TEN) if (typeof seg[key] !== 'number') throw new Error('種子 ' + SEEDS[i] + ' 的 JSON 沒有「' + key + '」');
  });
  const band = bands();
  /* 一項的三段與合併：合併是三段逐項平均、取兩位（三段各 300 場等權） */
  const row = (pick) => {
    const three = segs.map(pick);
    return { three, merged: Number(two((three[0] + three[1] + three[2]) / 3)) };
  };
  const rows = TEN.map((key) => ({ key, ...row((seg) => seg[key]) }));
  rows.push({ key: GAP, ...row((seg) => Number(two(seg.終局能力 - seg.終局對齊))) });

  const fence = ['```',
    right('種子 1~300', 22) + right('301~600', 11) + right('601~900', 10) + right('合併 900', 10) + right('區間', 10),
    ...rows.slice(0, TEN.length).map(({ key, three, merged }) => key + right(two(three[0]), 22 - width(key))
      + right(two(three[1]), 11) + right(two(three[2]), 10) + right(two(merged), 10) + right(band[key].text, 10)),
    '```'];

  const margins = ['| 項 | 合併 | 區間 | 合併離最近的界 | 三段之間差 | 三段裡最貼邊的 |', '|---|---:|---|---|---:|---|'];
  const outside = [];
  const onEdge = [];
  for (const { key, three, merged } of rows) {
    const b = band[key];
    const near = three.map((value, i) => ({ value, seed: SEEDS[i], at: edge(value, b) }))
      .sort((x, y) => (x.at[2] !== y.at[2] ? (x.at[2] ? -1 : 1) : (x.at[2] ? y.at[1] - x.at[1] : x.at[1] - y.at[1])))[0];
    const spread = Math.max(...three) - Math.min(...three);
    margins.push('| ' + key + ' | ' + two(merged) + ' | ' + b.text + ' | ' + edgeText(edge(merged, b)) + ' | ' + two(spread)
      + ' | 種子 ' + near.seed + ' 的 ' + two(near.value) + '，' + (near.at[2] ? '出了' : '離') + near.at[0] + ' ' + two(near.at[1]) + ' |');
    if (edge(merged, b)[2]) outside.push('合併的' + key + ' ' + two(merged) + '（區間 ' + b.text + '）');
    three.forEach((value, i) => {
      if (edge(value, b)[2]) outside.push('種子 ' + SEEDS[i] + ' 的' + key + ' ' + two(value) + '（單段）');
      else if (value === b.lo || value === b.hi) onEdge.push('種子 ' + SEEDS[i] + ' 的' + key + ' ' + two(value));
    });
  }
  const verdict = outside.length ? '出了區間的：' + outside.join('、') + '。'
    : '合併每一項都在區間內；三段單段也都在' + (onEdge.length ? '，在界上的：' + onEdge.join('、') : '、沒有一項在界上') + '。';

  /* 按場算的結局比例：尺是那一項自己在 900 場的二項標準誤 sqrt(p(1−p)/900)，p 取合併 */
  const rulers = ['| 結局 | 900 場的二項標準誤 | 合併離最近的界是幾把尺 |', '|---|---:|---:|'];
  for (const key of ENDINGS) {
    const { merged } = rows.find((one) => one.key === key);
    const p = merged / 100;
    const se = Math.sqrt(p * (1 - p) / 900) * 100;
    const at = edge(merged, band[key]);
    rulers.push('| ' + key + ' | ' + two(se) + 'pp | ' + (se > 0 ? (at[2] ? '出了 ' : '') + two(at[1] / se) : '—') + ' |');
  }
  return [...fence, '', verdict, '', ...margins, '', ...rulers];
}

/* 說明梯子的登場 cap：tools/debut.mjs --json 量的（量法在那一支的檔頭）。名字是那一項的 label、條件是 unlock（第二種形狀是
   second.when）的原始碼，都從程式讀；掛條件的一項一列，照第一層與中位排；開局就在的併成一列 */
function debutTable(m) {
  const ok = (row) => row && typeof row.label === 'string' && typeof row.when === 'string' && !row.when.includes('|')
    && Number.isInteger(row.tier) && Number.isInteger(row.games) && Number.isInteger(row.reached)
    && (row.p === null || (Array.isArray(row.p) && row.p.length === 3 && row.p.every((one) => typeof one === 'number')));
  if (!m || !Array.isArray(m.atStart) || !m.atStart.length || !Array.isArray(m.rows) || !m.rows.length || !m.rows.every(ok)) {
    throw new Error('慢的區塊那一項給的登場 cap 形狀不對（tools/debut.mjs --json 印的）');
  }
  const caps = (row) => (row.p ? row.p.join(' · ') : '沒有一場走到')
    + (row.reached < row.games ? '（' + row.games + ' 場裡 ' + row.reached + ' 場走到）' : '');
  const rows = m.rows.slice().sort((a, b) => a.tier - b.tier || (a.p && b.p ? a.p[1] - b.p[1] : 0));
  return [
    '| 這一項的 unlock（第二種形狀是 `second.when`） | 第一層 | 量到的登場 cap（p10 · 中位 · p90） |',
    '|---|---|---|',
    '| 開局就在 | ' + [...new Set(m.atStart.map((one) => 'L' + one.tier))].join('、') + ' | '
      + m.atStart.map((one) => one.label).join('／') + ' |',
    ...rows.map((row) => '| ' + code(row.when) + ' | L' + row.tier + ' | ' + row.label + ' ' + caps(row) + ' |'),
  ];
}

/* 名字 → 放在哪一份文件、產什麼。一塊只准出現一次：同一個數只在一個區塊裡。
   slow 是慢的區塊要的那一份量到的數（docBlocks 的 slow 參數裡的鍵）；沒有 slow 的是快的。
   against 是不一樣的時候訊息寫「跟什麼不一樣」，沒寫是「樹上數的」。內容的個數那幾塊產哪幾筆在 COUNTS */
const counted = (name) => (ctx) => countBlock(ctx, name);
const BLOCKS = {
  tree: { doc: 'MAINTENANCE.md', what: 'src/、test/、tools/ 各有幾個 .mjs、怎麼分', make: tree },
  rules: { doc: 'MAINTENANCE.md', what: '測試檔頭「規矩「名」：」那一行抽的：每一條規矩的家與別處也檢查它的', make: rules },
  'rule-pools': { doc: 'MAINTENANCE.md', what: '規則層那幾池各幾則、registry.mjs 併完之後', make: counted('rule-pools') },
  'content-pools': { doc: 'MAINTENANCE.md', what: '內容層那幾池各幾則、registry.mjs 併完之後', make: counted('content-pools') },
  'origin-words': { doc: 'MAINTENANCE.md', what: '換字的表幾張、帶 tagBy／labelBy 的選項幾個', make: counted('origin-words') },
  decide: { doc: 'MAINTENANCE.md', what: '帶 decide 的金框與後續', make: counted('decide') },
  until: { doc: 'ADDING-CONTENT.md', what: '掛 until 的小事件與連鎖', make: counted('until') },
  echoes: { doc: 'ADDING-CONTENT.md', what: '帶 after 的小事件與連鎖、回聲鏈幾條', make: counted('echoes') },
  accord: { doc: 'ADDING-CONTENT.md', what: '共管那三池各幾個、掛在哪', make: counted('accord') },
  refs: { doc: 'ADDING-CONTENT.md', what: '考據幾組幾條、每個大類底下幾類', make: counted('refs') },
  layout: { doc: 'ADDING-CONTENT.md', what: '文風那一節量出來的版面：小事件與金框照探針畫出來量',
    make: counted('layout') },
  'legend-pages': { doc: 'ADDING-CONTENT.md', what: '傳奇人物頁幾行幾字：Jeff Dean 那兩頁與其他每一位',
    make: counted('legend-pages') },
  'news-sample': { doc: 'ADDING-CONTENT.md', what: '--audit 取樣的業界動態收到幾則、在 ' + NEWS_COLS + ' 欄畫成幾行',
    make: counted('news-sample') },
  'first-quarter-image': { doc: 'README.md', what: '玩法那一幀第一季的畫面的圖那一行與替代文字（圖檔裡的標題是同一句）',
    against: '遊戲畫的', make: (ctx) => [ctx.frame().image] },
  'first-quarter': { doc: 'README.md', what: '玩法那一幀第一季的畫面的文字版，tools/first-quarter.mjs 畫的', against: '遊戲畫的',
    make: (ctx) => ['```', ...ctx.frame().text, '```'] },
  tests:{ doc: 'MAINTENANCE.md', slow: 'tests', what: '三層各幾條', make: testCounts },
  ratchets: { doc: 'MAINTENANCE.md', slow: 'ratchets', what: 'style.test.mjs 棘輪的上限與實測', make: ratchets },
  audit46: { doc: 'MAINTENANCE.md', slow: 'audit46', what: '44 欄 --audit 第一行的超寬行數', make: audit46 },
  balance: { doc: 'MAINTENANCE.md', slow: 'balance', what: '平衡三段的十個數字、合併與離界', make: balance },
  debut: { doc: 'ADDING-CONTENT.md', slow: 'debut', what: '說明梯子的登場 cap，tools/debut.mjs 量的', make: debutTable },
};

/* 整份產的檔：路徑（樹根起、正斜線）→ 產什麼；slow、against 跟 BLOCKS 的同一個意思 */
const FILES = {
  [SVG_FILE]: { what: '玩法那一幀第一季的畫面的圖，tools/first-quarter.mjs 畫的', against: '遊戲畫的', make: (ctx) => ctx.frame().svg },
  [BAND_FILE]: { slow: 'bands', what: '平衡的區間記下來的界', make: bandFile },
};
const LONG = 160;   // 整份產的檔不一樣的時候，那一行最多印幾個字

/* 核數的句子：放在哪一份文件、那一行的開頭（文件裡區塊外面恰好一行）、gaps 回傳對不上的每一處（一處一句）。都是快的 */
const SENTENCES = [
  { doc: 'README.md', starts: '畫面是「', what: '玩法那一幀底下那一句（能力、對手、兩個價錢與效果）',
    gaps: (ctx, line) => sentenceGaps(line, ctx.frame().facts) },
];

/* 一份文件裡的區塊，與不過的每一處；行號從 1 起 */
function parse(doc, text) {
  const lines = text.split(LF);
  const found = [];
  const bad = [];
  let open = null;
  lines.forEach((line, i) => {
    const bare = line.trim();
    const head = OPEN.exec(bare);
    const tail = CLOSE.exec(bare);
    const where = doc + ':' + (i + 1) + '  ';
    if (head) {
      if (open) bad.push(where + 'gen:' + head[1] + ' 開在 gen:' + open.name + '（第 ' + open.line + ' 行開的）裡面：上一塊還沒關');
      else open = { name: head[1], line: i + 1, start: i };
    } else if (tail) {
      if (!open) bad.push(where + '/gen:' + tail[1] + ' 前面沒有開頭的記號');
      else if (tail[1] !== open.name) bad.push(where + '/gen:' + tail[1] + ' 關的不是第 ' + open.line + ' 行開的 gen:' + open.name);
      else found.push({ name: open.name, line: open.line, start: open.start, end: i });
      open = null;
    } else if (LOOKS.test(line)) {
      bad.push(where + '記號要自己一行，不放進表格的格子或句子裡：' + bare.slice(0, 80));
    } else if (!open && CONFLICT.test(line)) {
      bad.push(where + '合併衝突的記號「' + bare.slice(0, 40) + '」在區塊外面：寫回換不掉，要手清');
    }
  });
  if (open) bad.push(doc + ':' + open.line + '  gen:' + open.name + ' 開了沒關：到檔尾都沒有 /gen:' + open.name);
  return { lines, found, bad };
}

/*
 * 比對或寫回：回傳 { ok, note, detail }，跟一鍵檢查每一項同一個形狀。
 * 不帶 slow：只處理快的區塊、快的整份產的檔與核數的句子（慢的照樣核記號，內容不比）；內容的個數與那一幀第一季的畫面在這時候各開一個子行程。
 * 帶 slow（{ tests, ratchets, audit46, balance, debut, bands, why }，量不到的那一份是 null，why 寫為什麼）：只處理慢的區塊與慢的整份產的檔；
 * 量不到的那一塊不比、不寫，ok 為假。
 * write 為真：記號都對、名字都在 BLOCKS 裡，就把不一樣的區塊整段換掉、寫回那一份文件
 */
export function docBlocks({ write = false, slow = null } = {}) {
  const bad = [];
  const docs = [];
  const seen = new Map();
  for (const doc of DOCS) {
    const file = path.join(ROOT, doc);
    const parsed = parse(doc, fs.readFileSync(file, 'utf8'));
    bad.push(...parsed.bad);
    for (const block of parsed.found) {
      const def = Object.hasOwn(BLOCKS, block.name) ? BLOCKS[block.name] : null;
      const where = doc + ':' + block.line + '  gen:' + block.name;
      if (!def) bad.push(where + ' 沒有這個名字：可以寫的是 ' + Object.keys(BLOCKS).join('、') + '（tools/doc-blocks.mjs 的 BLOCKS）');
      else if (def.doc !== doc) bad.push(where + ' 該放在 ' + def.doc);
      else if (seen.has(block.name)) bad.push(where + ' 第二次出現（第一次在 ' + seen.get(block.name) + '）：一塊只准一次');
      else seen.set(block.name, doc + ':' + block.line);
    }
    docs.push({ doc, file, ...parsed });
  }
  for (const [name, def] of Object.entries(BLOCKS)) {
    if (!seen.has(name)) bad.push(def.doc + '  找不到 gen:' + name + ' 那一塊（' + def.what + '）');
  }
  if (bad.length) return { ok: false, note: '記號或衝突沒過' + (write ? '，一個檔都沒寫' : ''), detail: bad };

  const mine = (def) => (slow ? Boolean(def.slow) : !def.slow);
  let res = null;
  let frame = null;
  /* 那一幀第一季的畫面：README 那一塊與那一張圖共用，一次 docBlocks 只畫一次；畫不出來，兩樣都丟同一個錯 */
  const drawn = () => {
    if (!frame) {
      try { frame = { value: firstQuarter() }; } catch (err) { frame = { err }; }
    }
    if (frame.err) throw frame.err;
    return frame.value;
  };
  const ctx = { counts: () => (res = res || contentCounts()), frame: drawn, told: false };
  const diff = [];
  const unmeasured = [];
  let changed = 0;
  let compared = 0;
  /* 整份產的檔先做：平衡那一塊的區間讀 BAND_FILE，收緊了一個界的那一次寫回，要讀到寫回之後的 */
  let files = 0;
  for (const [name, def] of Object.entries(FILES)) {
    if (!mine(def)) continue;
    const where = name + '（整份產的檔）';
    let made = null;
    try {
      if (def.slow && !slow[def.slow]) throw new Error('這一次量不到（' + slow.why[def.slow] + '）');
      made = def.make(def.slow ? slow[def.slow] : ctx);
    } catch (err) {
      unmeasured.push(where + ' 沒比' + (write ? '、沒寫' : '') + '：' + String(err && err.message ? err.message : err));
      continue;
    }
    files++;
    const file = path.join(ROOT, name);
    const was = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (was === made) continue;
    changed++;
    if (write) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, made);
    }
    if (was === null) {
      diff.push(where + ' 還沒有這個檔（' + def.what + '）');
      continue;
    }
    diff.push(where + ' 跟' + (def.against || '這一次量的') + '不一樣（' + def.what + '）');
    const [now, want] = [was.split(LF), made.split(LF)];
    const k = now.findIndex((line, i) => line !== want[i]);
    const row = k < 0 ? now.length : k;
    diff.push('  第 ' + (row + 1) + ' 行寫的：' + around(now[row], want[row]));
    diff.push('  該是：' + around(want[row], now[row]));
  }
  for (const one of docs) {
    const out = [];
    let from = 0;
    for (const block of one.found) {
      const def = BLOCKS[block.name];
      if (!mine(def)) continue;
      const where = one.doc + ':' + block.line + '  gen:' + block.name;
      let made = null;
      if (def.slow && (slow[def.slow] === null || slow[def.slow] === undefined)) {
        unmeasured.push(where + ' 沒比' + (write ? '、沒寫' : '') + '：這一次量不到（' + ((slow.why && slow.why[def.slow]) || '沒有量') + '）');
      } else {
        try {
          made = def.slow ? def.make(slow[def.slow]) : def.make(ctx);
        } catch (err) {
          unmeasured.push(where + ' 沒比' + (write ? '、沒寫' : '') + '：' + String(err && err.message ? err.message : err));
        }
      }
      if (!made) continue;
      compared++;
      const body = one.lines.slice(block.start + 1, block.end);
      out.push(...one.lines.slice(from, block.start + 1), ...made);
      from = block.end;
      if (body.join(LF) === made.join(LF)) continue;
      changed++;
      diff.push(where + ' 跟' + (def.slow ? '這一次量的' : def.against || '樹上數的') + '不一樣（' + def.what + '）');
      let shown = 0;
      for (let k = 0; k < Math.max(body.length, made.length) && shown < SHOWN; k++) {
        if (body[k] === made[k]) continue;
        shown++;
        diff.push('  第 ' + (block.start + 2 + k) + ' 行寫的：' + (body[k] === undefined ? '（沒有這一行）' : body[k]));
        diff.push('  該是：' + (made[k] === undefined ? '（沒有這一行）' : made[k]));
      }
    }
    out.push(...one.lines.slice(from));
    if (write && out.join(LF) !== one.lines.join(LF)) fs.writeFileSync(one.file, out.join(LF));
  }
  /* 核數的句子：手寫的，不寫回；對不上的每一處一行，寫回的那一次也照樣報、照樣不過 */
  let said = 0;
  const wrong = [];
  for (const def of slow ? [] : SENTENCES) {
    const one = docs.find((d) => d.doc === def.doc);
    const inBlock = (i) => one.found.some((block) => i >= block.start && i <= block.end);
    const at = one.lines.map((line, i) => (line.startsWith(def.starts) && !inBlock(i) ? i : -1)).filter((i) => i >= 0);
    if (at.length !== 1) {
      wrong.push(def.doc + '  ' + def.what + '：開頭是「' + def.starts + '」的' + (at.length ? '有 ' + at.length + ' 行' : '一行都沒有')
        + '，該恰好一行（那一句改寫或拿掉了，tools/doc-blocks.mjs 的 SENTENCES 跟著改）');
      continue;
    }
    const where = def.doc + ':' + (at[0] + 1) + '  ' + def.what;
    let gaps;
    try {
      gaps = def.gaps(ctx, one.lines[at[0]]);
    } catch (err) {
      unmeasured.push(where + ' 沒核：' + String(err && err.message ? err.message : err));
      continue;
    }
    said++;
    for (const gap of gaps) wrong.push(where + '：' + gap);
  }
  if (wrong.length) wrong.push('核數的句子是手寫的：照上面改那一句（--write 不改它）');
  /* 快的那一次連整份產的檔一起數，一塊或一份都算一處 */
  const unit = slow ? ' 塊' : ' 處';
  const total = compared + ' 塊' + (files ? '、整份產的檔 ' + files + ' 份' : '') + (said ? '、核數的句子 ' + said + ' 句' : '');
  const skipped = unmeasured.length ? '；' + unmeasured.length + unit + '沒比' : '';
  const off = wrong.length ? '；核數的句子對不上 ' + (wrong.length - 1) + ' 處' : '';
  if (write) {
    return { ok: !unmeasured.length && !wrong.length,
      note: total + '，' + (changed ? '換掉 ' + changed + unit : '都跟樹一致、沒有要換的') + skipped + off,
      detail: [...unmeasured, ...wrong] };
  }
  if (changed) {
    diff.push('照樹重產：npm run check -- ' + (slow ? '--write（完整的一次）' : '--fast --write')
      + '（區塊以外的字不動，整份產的檔整份重寫）');
  }
  return { ok: !changed && !unmeasured.length && !wrong.length,
    note: total + (changed ? '，' + changed + unit + '跟樹不一致' : '，都跟樹一致') + skipped + off,
    detail: [...unmeasured, ...diff, ...wrong] };
}

/* 整份產的檔不一樣的那一行：一行可能很長，從第一個不一樣的字前面一點印起，最多 LONG 個字 */
function around(line, other) {
  if (line === undefined) return '（沒有這一行）';
  let at = 0;
  while (at < line.length && line[at] === (other || '')[at]) at++;
  const from = Math.max(0, at - 40);
  const cut = line.slice(from, from + LONG);
  return (from ? '…' : '') + cut + (from + LONG < line.length ? '…' : '');
}

/* 單獨跑：node tools/doc-blocks.mjs [--write]，只處理快的區塊與整份產的檔。--count 是這一支叫自己的那一半（數內容的子行程），印一份 JSON */
if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--count') {
    process.stdout.write(JSON.stringify(await countContent()) + LF);
  } else if (args.some((arg) => arg !== '--write')) {
    console.log('用法：node tools/doc-blocks.mjs [--write]（一鍵檢查叫它：npm run check -- --fast --write）');
    process.exit(2);
  } else {
    const res = docBlocks({ write: args.includes('--write') });
    console.log((res.ok ? '✓ ' : '✗ ') + res.note);
    for (const line of res.detail) console.log('  ' + line);
    const slowOnes = Object.keys(BLOCKS).filter((name) => BLOCKS[name].slow);
    if (res.ok) console.log('  慢的 ' + slowOnes.join('、') + ' 這一支單獨跑不比：要跑完整的一鍵檢查（npm run check）');
    process.exitCode = res.ok ? 0 : 1;
  }
}
