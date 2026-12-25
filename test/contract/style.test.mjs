/*
 * 風格規則 —— 從 Google Python Style Guide 轉譯過來的那幾條，分兩個地方守。
 *
 * 為什麼要有：命名、說明、版面與死碼這一類的約定寫錯了，沒有任何一條行為測試會紅，
 * 靠人記得守不住，所以寫成掃描。
 *
 * 這一支自己掃 src/ 的，鎖 0 與鎖格式的那幾條（R 是規則的編號，不連號）：
 *   R10  每個模組的檔頭至少三行（鎖 0）
 *   R11  TODO 的格式（鎖格式）
 *   R18  import 的模組路徑照字母排（鎖 0）
 *   R19  縮排兩格、不用 tab（鎖 0）
 *   R20  匯出要有別的檔案在用（鎖 0）
 * 與兩條棘輪。棘輪不編號，名字就是它數的東西：
 *   沒有緊鄰說明的頂層匯出   守「頂層匯出上面要有緊鄰的說明」
 *   超過 120 欄的程式碼行     守「程式碼行不超過 120 顯示欄」
 * 交給 ESLint 的：R2、R3、R4、R7、R12、R18 大括號內的名字、R20 沒用到的 import 與常數條件、R21，
 * 以及 src/、test/、tools/、agi-race.mjs 四區都開的那一批。規則在倉庫根目錄的 eslint.config.mjs，
 * 帶上限的記在 eslint-suppressions.json。最後兩條測試跑 ESLint：一條跑 npm run lint 那一個指令（違規數等於記數檔），
 * 一條是規則清單的體檢（換過去的那幾條各餵一段寫錯的程式，都要被報）。
 *
 * 棘輪是「記下現況當基準，只准變好不准變差」，基準是各條 describe 裡的 BASE；鎖 0 是一個都不准有。
 * 棘輪的實測要恰好等於 BASE：多了紅、列出每一個；修掉了卻沒把 BASE 收下來也紅，訊息講要收到幾 —— 不收，餘裕裡會悄悄長回來
 * （跟 ESLint 記數檔一樣只准往下收）。兩條棘輪各用 t.diagnostic 印一行「棘輪「超過 120 欄的程式碼行」上限 N 實測 N」：
 * 一鍵檢查（tools/check.mjs）跑三層時從 tap 收這一行，照引號裡的名字寫進 MAINTENANCE.md 產的那一張棘輪表
 * （tools/doc-blocks.mjs 的 RATCHETS 列著這兩個名字）。這一行的字改了，一鍵檢查的慢的區塊那一項就不過、講是哪一個沒印。
 * ESLint 那一邊的上限是記數檔：每個檔、每條規則一個數。
 *
 * 這一支的規則判在骨架上，不判在原始碼的行上：src/ 有六千多行是內容（中文敘事字串與資料欄位），
 * `b: ['他說：「先做出來，再談安全。」']` 裡有逗號、冒號、括號與 if/for 這些字，但它一行程式碼都不是。
 * 挖空的工作在 tools/classify.mjs：它回傳的 code 與 kind 跟原始碼等長且逐字元對齊，
 * 所以行號與欄位都還對得上。分類器自己的測試在 classify.test.mjs。
 * 掃描器不是 parser：**它抓到的都是真的問題；它沒抓到不代表沒問題。**
 * describe('掃描器自己') 那一組是它的體檢：骨架的括號要配得起來、引號不能落單。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

const skel = (src) => classify(src).code;
const lineOf = (src, idx) => src.slice(0, idx).split(LF).length;

/* 每個檔案掃一次就好 —— 重複分類會讓這支測試變慢。 */
const SRC = {};
for (const f of FILES) {
  const src = read(f);
  const { code, kind } = classify(src);
  SRC[f] = {
    src,
    code,
    kind,
    raw: src.split(LF),
    codeLines: code.split(LF),
    kindLines: kind.split(LF),
  };
}

/* ═══════════ 骨架上的小工具 ═══════════ */

/* 頂層匯出：名字、宣告種類、行號 */
function exportsOf(f) {
  const { src, code } = SRC[f];
  const out = [];
  for (const m of code.matchAll(/^export\s+(const|let|var|function|async function|class)\s+([\w$]+)\s*(=)?/gm)) {
    out.push({ file: f, name: m[2], kw: m[1], line: lineOf(src, m.index), after: m.index + m[0].length });
  }
  return out;
}
const ALL_EXPORTS = FILES.flatMap(exportsOf);

/* import 的模組路徑，R18 用 */
function importsOf(f) {
  const { src } = SRC[f];
  const paths = [];
  /* 路徑要從原始碼讀 —— 骨架把字串內容挖掉了 */
  for (const m of src.matchAll(/^import\s[^;]*?from\s*'([^']+)'/gm)) {
    if (SRC[f].kind[m.index] === 'c') paths.push(m[1]);
  }
  return { paths };
}
const IMPORTS = Object.fromEntries(FILES.map((f) => [f, importsOf(f)]));

/* 每一行歸一類：邏輯／內容／結構／註解／空白。量寬度的那一條棘輪只量邏輯與結構兩類（程式碼那半邊）。 */
const LOGIC = /[(=]|=>|[+\-*/%<>!&|?]|\b(?:if|else|for|while|do|switch|case|catch|try|return|const|let|var|function|class|await|async|new|typeof|delete|throw|import|export|of|in)\b/;
function lineKinds(f) {
  const { codeLines, kindLines } = SRC[f];
  return codeLines.map((c, i) => {
    const k = kindLines[i] || '';
    if (!c.trim() && !k.includes('s')) return k.includes('m') ? 'comment' : 'blank';
    if (LOGIC.test(c)) return 'logic';
    if (k.includes('s')) return 'content';
    if (c.trim()) return 'structure';
    return 'comment';
  });
}

/* 顯示寬度：全形字佔兩欄。版面預算是硬的，用 .length 量會少算一半。 */
const isWide = (cp) => (cp >= 0x1100 && (cp <= 0x115f
  || (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f)
  || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff)
  || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60)
  || (cp >= 0xffe0 && cp <= 0xffe6)));
function displayWidth(text) {
  let w = 0;
  for (const ch of text) w += isWide(ch.codePointAt(0)) ? 2 : 1;
  return w;
}

/*
 * R20 的分母：src/ 之外還要看 test/ 與 tools/ 與進入點，否則「只被測試用到」
 * 的匯出會被誤判成沒人用。骨架再挖掉屬性名位置的識別字，做法照 check-modules.mjs。
 */
const ROOT = path.dirname(SRC_DIR);
const CORPUS = {};
(function collect(dir, label) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) { collect(p, label + name + '/'); continue; }
    if (!name.endsWith('.mjs')) continue;
    CORPUS[label + name] = skel(fs.readFileSync(p, 'utf8')).split('...').join(' ')
      .replace(/(^|[{,])(\s*)[A-Za-z_$][\w$]*(\s*):/gm, '$1$2$3:');
  }
})(path.join(ROOT, 'src'), 'src/');
for (const d of ['test', 'tools']) {
  (function collect(dir, label) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { collect(p, label + name + '/'); continue; }
      if (!name.endsWith('.mjs')) continue;
      CORPUS[label + name] = skel(fs.readFileSync(p, 'utf8'));
    }
  })(path.join(ROOT, d), d + '/');
}
CORPUS['agi-race.mjs'] = skel(fs.readFileSync(path.join(ROOT, 'agi-race.mjs'), 'utf8'));

/* ═══════════ 掃描器自己的體檢 ═══════════ */

describe('掃描器自己', () => {
  test('骨架的括號配得起來 —— 配不起來表示字元分類走鐘了', () => {
    const broken = [];
    for (const f of FILES) {
      const s = SRC[f].code;
      for (const [a, b] of [['(', ')'], ['{', '}'], ['[', ']']]) {
        const ca = (s.match(new RegExp('\\' + a, 'g')) || []).length;
        const cb = (s.match(new RegExp('\\' + b, 'g')) || []).length;
        if (ca !== cb) broken.push(`${f} ${a}${b} ${ca}/${cb}`);
      }
    }
    assert.deepEqual(broken, [], `骨架括號不平衡：${broken.join('、')}`);
  });

  test('骨架裡沒有落單的引號', () => {
    const broken = [];
    for (const f of FILES) {
      for (const q of ["'", '"', '`']) {
        const n = (SRC[f].code.match(new RegExp(q, 'g')) || []).length;
        if (n % 2) broken.push(`${f} ${q} ${n}`);
      }
    }
    assert.deepEqual(broken, [], `引號落單：${broken.join('、')}`);
  });

  test('掃得到 50 個模組與三百多個頂層匯出 —— 數字掉下去表示掃描器瞎了', () => {
    assert.ok(FILES.length >= 50, `只掃到 ${FILES.length} 個模組`);
    assert.ok(ALL_EXPORTS.length >= 280, `只掃到 ${ALL_EXPORTS.length} 個頂層匯出`);
  });
});

/* ═══════════ 一、註解與 docstring ═══════════ */

describe('頂層匯出上面要有緊鄰的說明', () => {
  /*
   * 判準是「不讀程式碼就寫得出呼叫」。這個專案的「為什麼」註解是教科書等級的
   * （eraInflation 有 36 行記著每一級的現實錨點，giftInflation 記著三次調整各量到什麼），
   * 缺的只有「這是什麼」那一層 —— 讀完 smallSpendInflation 的註解還是不知道它回傳倍率還是金額。
   *
   * 棘輪往下走的方式有兩條：補說明，或是那個匯出根本不該 export（見 R20）。
   */
  const BASE = 124;
  test('沒有緊鄰說明的頂層匯出只准變少', (t) => {
    const bare = [];
    for (const e of ALL_EXPORTS) {
      const { raw, kindLines } = SRC[e.file];
      const prev = raw[e.line - 2];
      const prevKind = kindLines[e.line - 2] || '';
      const ok = prev !== undefined && prev.trim() && prevKind.includes('m')
        && (/\*\/\s*$/.test(prev.trim()) || /^\s*(?:\/\/|\/\*)/.test(prev));
      if (!ok) bare.push(`${e.file}:${e.line} ${e.name}`);
    }
    t.diagnostic(`棘輪「沒有緊鄰說明的頂層匯出」上限 ${BASE} 實測 ${bare.length}`);
    assert.ok(bare.length >= BASE,
      `沒有緊鄰說明的頂層匯出只剩 ${bare.length} 個，上限還寫 ${BASE}：把 test/contract/style.test.mjs 這一條的 BASE 收到 ${bare.length}`
      + '（修掉的那幾個不收，會在餘裕裡悄悄長回來）');
    assert.ok(bare.length <= BASE,
      `沒有緊鄰說明的頂層匯出變成 ${bare.length} 個，上限 ${BASE}：新的那一個補上說明（全部 ${bare.length} 個照檔名列在底下）\n  `
      + bare.join('\n  '));
  });
});

describe('R10 模組要有一段說明它是什麼', () => {
  /*
   * 章節橫幅（/* ═══ 季度結算 ═══ *\/ 那一行）不算說明 ——
   * 它只講了標題。要求是 import 之後的第一個註解區塊至少三行，
   * 講清楚「這個檔案是什麼、誰會用它」。
   */
  test('每個模組的檔頭至少三行（鎖 0）', () => {
    const thin = [];
    for (const f of FILES) {
      const { raw, codeLines, kindLines } = SRC[f];
      let i = 0;
      while (i < raw.length && (!raw[i].trim() || /^import\s/.test(raw[i]))) i++;
      let n = 0;
      while (i + n < raw.length && (kindLines[i + n] || '').includes('m')
             && !(codeLines[i + n] || '').trim()) n++;
      if (n < 3) thin.push(`${f}（${n} 行）`);
    }
    assert.deepEqual(thin, [],
      '這些模組只有標題、沒有說明：\n  ' + thin.join('\n  '));
  });
});

describe('R11 TODO 格式', () => {
  /* 全專案現在 0 個。趁還沒有第一個的時候把格式鎖住，第一個就寫對。 */
  test('TODO 要寫成 `TODO: <連結或人> - <要做什麼>`（鎖格式）', () => {
    const bad = [];
    for (const f of FILES) {
      const { src, kind } = SRC[f];
      for (const m of src.matchAll(/\b(?:TODO|FIXME|XXX|HACK)\b[^\n]*/g)) {
        if (kind[m.index] !== 'm') continue;              // 只管註解裡的
        if (!/^TODO:\s*\S+\s+-\s+\S/.test(m[0])) bad.push(`${f}:${lineOf(src, m.index)} ${m[0].trim()}`);
      }
    }
    assert.deepEqual(bad, [], '這些 TODO 沒有照格式寫：\n  ' + bad.join('\n  '));
  });
});

/* ═══════════ 二、版面與結構 ═══════════ */

describe('程式碼行不超過 120 顯示欄', () => {
  /*
   * 上限是 120 不是 80，而且只套用在程式碼行上 —— 理由是量得出來的：
   * 80 欄會把所有中文敘事行判成違規（>100 欄的行裡有 291 行是純敘事），
   * 那條規則會立刻被所有人忽略。敘事與資料行不設限。
   *
   * 剩下超寬的那幾行裡，拆不掉的那一類是長 import 名單（例如 core/term.mjs:2 的 121 欄）：
   * R10 從檔案開頭逐行往下找檔頭註解，遇到不是 `import` 開頭的續行就停，
   * 所以跨行 import 會讓它判成這個檔沒有檔頭。兩條規則互卡。
   * 往同一個模組多開一行 `import` 是可行的解，但中間不能夾註解。
   */
  const BASE = 43;
  test('超過 120 欄的程式碼行只准變少', (t) => {
    const over = [];
    for (const f of FILES) {
      const kinds = lineKinds(f);
      const { raw } = SRC[f];
      kinds.forEach((k, i) => {
        if (k !== 'logic' && k !== 'structure') return;
        const w = displayWidth(raw[i]);
        if (w > 120) over.push(`${f}:${i + 1}（${w} 欄）`);
      });
    }
    t.diagnostic(`棘輪「超過 120 欄的程式碼行」上限 ${BASE} 實測 ${over.length}`);
    assert.ok(over.length >= BASE,
      `超過 120 欄的程式碼行只剩 ${over.length} 行，上限還寫 ${BASE}：把 test/contract/style.test.mjs 這一條的 BASE 收到 ${over.length}`
      + '（修掉的那幾行不收，會在餘裕裡悄悄長回來）');
    assert.ok(over.length <= BASE,
      `超過 120 欄的程式碼行變成 ${over.length} 行，上限 ${BASE}：新的那一行縮到 120 欄以內（全部 ${over.length} 行照檔名列在底下）\n  `
      + over.join('\n  '));
  });
});

describe('R18 import 排序', () => {
  /*
   * 排序不只是整齊：ESM 的模組求值順序就是 import 的書寫順序，而這個專案有
   * 一個循環群組。一個「自己定的」順序等於一個沒有人記得的約定，
   * 所以改成一條機械規則 —— 真正在守求值順序的是 modules.test.mjs 的
   * 「每一個模組都能單獨當進入點載入」。
   * 大括號內的名字照 ASCII 排由 ESLint 的 sort-imports 守；路徑的順序 ESLint 沒有對應的規則，在這裡。
   */
  test('模組路徑依字母排序（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      const local = IMPORTS[f].paths.filter((p) => p.startsWith('.'));
      const sorted = [...local].sort();
      if (local.join() !== sorted.join()) bad.push(`${f}\n      應為：${sorted.join(' ')}`);
    }
    assert.deepEqual(bad, [], 'import 路徑沒排序：\n  ' + bad.join('\n  '));
  });
});

describe('R19 縮排兩格、不用 tab', () => {
  /*
   * .editorconfig 定兩格，這一條是守它的那一道。
   *
   * 只檢查「敘述開頭」那種區塊開頭（行首括號深度為 0）—— 跨行的條件式
   * 續行本來就會對齊到別的位置，那不是縮排問題。
   */
  test('不准有 tab 縮排（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      SRC[f].codeLines.forEach((l, i) => { if (/^\s*\t/.test(l)) bad.push(`${f}:${i + 1}`); });
    }
    assert.deepEqual(bad, [], 'tab 縮排：' + bad.join('、'));
  });

  test('區塊內文比開頭多縮兩格（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      const lines = SRC[f].codeLines;
      let depth = 0;
      for (let i = 0; i < lines.length; i++) {
        const atStart = depth;
        for (const ch of lines[i]) {
          if (ch === '(' || ch === '[') depth++;
          else if (ch === ')' || ch === ']') depth--;
        }
        if (atStart !== 0 || !lines[i].trim() || !/\{\s*$/.test(lines[i])) continue;
        const ind = lines[i].match(/^ */)[0].length;
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j >= lines.length || /^\s*\}/.test(lines[j])) continue;
        const nind = lines[j].match(/^ */)[0].length;
        if (nind !== ind + 2) bad.push(`${f}:${i + 1}（開頭 ${ind} → 內文 ${nind}）`);
      }
    }
    assert.deepEqual(bad, [], '這些區塊的內文不是比開頭多兩格：\n  ' + bad.join('\n  '));
  });
});

describe('R20 不要留死碼', () => {
  /* 沒用到的 import 與常數條件由 ESLint 守（no-unused-vars、no-constant-condition）；跨檔有沒有人用 ESLint 看不到，在這裡。 */
  const BASE_LOCAL = 0;

  test(`匯出要真的有別的檔案在用（棘輪：目前 ${BASE_LOCAL} 個沒有，不准更多）`, () => {
    /*
     * 「只在自己的檔案裡出現過」的匯出根本不該 export —— 那不是「要補 docstring」，
     * 是公開面太大。掃法照 check-modules.mjs：骨架再挖掉屬性名位置的識別字，
     * 免得內容模組的 { tl: [...] } 被當成對 tl() 的引用。
     *
     * 分母含 test/ 與 tools/ 與進入點：只被測試用到的匯出是**該留著**的，
     * 它們不算違反。
     *
     * 「文件引用了它」不是留著一個 export 的理由，那是倒過來的：公開面該由
     * 呼叫端決定。模組內的狀態就留在模組內，用 export 的存取函式進出
     * （term.mjs 的 CAPTURE 配 capBegin/capEnd 就是這個形狀）。
     */
    const outside = [];
    for (const e of ALL_EXPORTS) {
      const re = new RegExp('(?<![\\w$.])' + e.name.replace(/\$/g, '\\$') + '(?![\\w$])');
      const used = Object.entries(CORPUS).some(([name, text]) => name !== 'src/' + e.file && re.test(text));
      if (!used) outside.push(`${e.file}:${e.line} ${e.name}`);
    }
    assert.ok(outside.length <= BASE_LOCAL,
      `沒有別的檔案在用的匯出變成 ${outside.length} 個了（基準 ${BASE_LOCAL}）。`
      + '前十個：\n  ' + outside.slice(0, 10).join('\n  '));
  });
});

/* ═══════════ 三、交給 ESLint 的那幾條 ═══════════ */

describe('ESLint：eslint.config.mjs 的規則，上限在 eslint-suppressions.json', () => {
  /*
   * 跑的就是 npm run lint 那一個指令（eslint .），結束碼不是 0 就紅：
   * 1 是有違規，或某個檔某條規則比記數檔記的多（從一個檔搬到另一個檔也算）；
   * 2 是清掉了而記數檔沒跟著改，照 ESLint 印的那一句跑 --prune-suppressions。
   * 沒裝 ESLint 也紅，訊息叫人在倉庫根目錄跑一次 npm ci；玩遊戲不必裝，維護才要。
   */
  const BIN = path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
  const SHOWN = 40;
  /* tools/mutate.mjs 跑測試時帶 AGI_MUTATING=1：突變弄壞的是行為，這一條那時候跳過，突變用的副本不必裝 ESLint */
  const SKIP = process.env.AGI_MUTATING === '1' ? '突變中：這一條守的是風格，不是行為' : false;
  test('ESLint 掃過的每一個檔，違規都恰好是記數檔記的那麼多（沒記的規則是 0）', { skip: SKIP }, () => {
    assert.ok(fs.existsSync(BIN),
      '找不到裝好的 ESLint（node_modules/eslint）：在倉庫根目錄跑一次 npm ci 再測。玩遊戲不必裝，維護才要');
    const r = spawnSync(process.execPath, [BIN, '.'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    const lines = (String(r.stdout || '') + String(r.stderr || '') + (r.error ? String(r.error) : ''))
      .split(LF).filter((l) => l.trim());
    const shown = lines.slice(0, SHOWN).join(LF + '  ')
      + (lines.length > SHOWN ? LF + '  …共 ' + lines.length + ' 行，全文跑 npm run lint 看' : '');
    assert.equal(r.status, 0,
      'ESLint 的結束碼是 ' + r.status + '，該是 0（1 是有違規或比記數檔記的多，2 是記數檔記的比實際多、要清）：'
      + LF + '  ' + shown);
  });

  /*
   * 規則清單的體檢。上面那一條只看違規數等於記數檔：設定檔裡換過去的規則被拿掉或改鬆，現在 0 處的那幾條
   * 拿掉之後還是 0 處，它照樣綠。這一條把故意寫錯的程式用 --stdin 餵給 ESLint（不在樹裡放寫錯的檔：
   * 放了會被 eslint . 掃到），手寫換過去的每一條至少一段，每一段都要被報。
   * 檔名放在 src/ 底下一層的資料夾：那幾條只掃 src/，範圍被改窄成只看最上層也會紅。
   * 判的是那一段有沒有被報、不看是哪一條規則報的：換一條規則守同一件事，這一條照樣綠。
   */
  const PROBE_FILE = 'src/core/eslint-probe.mjs';
  const PROBES = [
    ['R2 大寫的名字是函式（function 宣告）', ['export function SHOUT() { return 1; }']],
    ['R2 大寫的名字是函式（const 接箭頭）', ['export const YELL = () => 1;']],
    ['R3 白名單以外的單字元名字', ['export const q = 1;']],
    ['R4 匯出的名字以型別結尾（變數）', ['export const countNum = 1;']],
    ['R4 匯出的名字以型別結尾（函式）', ['export function nameStr() { return 1; }']],
    ['R7 內層的名字蓋掉外層同名的', [
      'export function outer(aa) {',
      '  const bb = aa;',
      '  const inner = () => { const bb = 2; return bb; };',
      '  return bb + inner();',
      '}']],
    ['R12 一個函式的判斷點超過 40（41 個 &&）', [
      'export function busy(aa) {',
      '  return ' + Array(42).fill('aa').join(' && ') + ';',
      '}']],
    ['R18 import 大括號內的名字沒照 ASCII 排', [
      "import { writeFileSync, readFileSync } from 'node:fs';",
      'export { readFileSync, writeFileSync };']],
    ['R20 import 了卻沒有人讀的名字', ["import { join } from 'node:path';"]],
    ['R20 條件是常數的 if', [
      'export function never() {',
      '  if (0) { return 1; }',
      '  return 2;',
      '}']],
    ['R21 用 == 比較', ['export function same(aa, bb) { return aa == bb; }']],
    ['R21 用 var', ['export var legacy = 1;']],
  ];
  /* 沒裝 ESLint 的時候上面那一條已經紅了、訊息叫人跑 npm ci；這一條跳過，同一個原因不紅兩條 */
  const NO_ESLINT = fs.existsSync(BIN) ? false : '沒裝 ESLint：上一條已經紅了，訊息叫人跑 npm ci';
  test('規則清單：手寫換過去的每一條各餵一段寫錯的程式，每一段都要被報', { skip: SKIP || NO_ESLINT }, () => {
    const lines = [];
    const spans = PROBES.map(([what, code]) => {
      const from = lines.length + 1;
      lines.push(...code);
      return { what, from, to: lines.length, first: code[0] };
    });
    const r = spawnSync(process.execPath, [BIN, '--stdin', '--stdin-filename', PROBE_FILE, '--format', 'json'],
      { cwd: ROOT, input: lines.join(LF) + LF, encoding: 'utf8', timeout: 120000 });
    let report = null;
    try { report = JSON.parse(r.stdout); } catch { /* 不是 JSON：下一個斷言把 ESLint 印的照印出來 */ }
    assert.ok(Array.isArray(report) && report.length === 1,
      'ESLint 沒有印出一份 JSON 報告（結束碼 ' + r.status + '）：' + LF + '  '
      + (String(r.stdout || '') + String(r.stderr || '')).split(LF).slice(0, 20).join(LF + '  '));
    const messages = report[0].messages;
    const fatal = messages.filter((m) => m.fatal);
    assert.equal(fatal.length, 0, 'ESLint 讀不懂餵給它的程式（該是 0 則、實際 ' + fatal.length + ' 則）：'
      + fatal.map((m) => '第 ' + m.line + ' 行 ' + m.message).join('；'));
    const hit = new Set(messages.filter((m) => m.severity === 2).map((m) => m.line));
    const reported = (s) => { for (let n = s.from; n <= s.to; n++) if (hit.has(n)) return true; return false; };
    const missed = spans.filter((s) => !reported(s));
    assert.equal(missed.length, 0,
      '該報的 ' + spans.length + ' 段裡有 ' + missed.length + ' 段 ESLint 沒報，該是 0 段'
      + '（eslint.config.mjs 裡守它的那一條被拿掉、範圍改窄或選項改鬆）：'
      + LF + '  ' + missed.map((s) => s.what + '：' + s.first).join(LF + '  '));
  });
});
