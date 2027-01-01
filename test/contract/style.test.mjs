/*
 * 風格規則 —— 從 Google Python Style Guide 轉譯過來的那幾條，手寫的掃描、ESLint 與 knip 各檢查其中幾條。
 *
 * 為什麼要有：命名、說明、版面與死碼這一類的約定寫錯了，沒有任何一條行為測試會紅，
 * 靠人記得會漏，所以寫成掃描。每一條都是一處都不准有。
 *
 * 這一支自己掃 src/ 的（R 是規則的編號，不連號；前兩條沒有編號）：
 *   頂層匯出上面要有緊鄰的說明，只承認 JSDoc，也就是 /** 開頭的區塊註解（鎖 0）
 *   程式碼行不超過 120 顯示欄（鎖 0）
 *   R10  每個模組的檔頭至少三行（鎖 0）
 *   R11  TODO 的格式（鎖格式）
 *   R19  縮排兩格、不用 tab（鎖 0）
 * 交給 knip 的：R20 匯出要有別的檔案在用（一鍵檢查的「沒有人用的匯出」那一項）。
 * 交給 ESLint 的：R2、R3、R4、R7、R12、R18 import 的順序、R20 沒用到的 import 與常數條件、R21，
 * 以及 src/、test/、tools/、agi-race.mjs 四區都開的那一批。規則在倉庫根目錄的 eslint.config.mjs。
 * npm test 不跑 ESLint：一鍵檢查（tools/check.mjs）的 ESLint 那一項跑它，任何一個檔多一處就不過，
 * 規則清單的體檢（每一條至少餵一段寫錯的程式，都要被報）也在那一項。
 *
 * 這一支的規則判在骨架上，不判在原始碼的行上：src/ 有六千多行是內容（中文敘事字串與資料欄位），
 * `b: ['他說：「先做出來，再談安全。」']` 裡有逗號、冒號、括號與 if/for 這些字，但它一行程式碼都不是。
 * 挖空的工作在 tools/classify.mjs：它回傳的 code 與 kind 跟原始碼等長且逐字元對齊，
 * 所以行號與欄位都還對得上。分類器自己的測試在 classify.test.mjs。
 * 掃描器不是 parser：**它列出的都是真的問題；它沒列出不代表沒問題。**
 * describe('掃描器自己') 那一組是它的體檢：骨架的括號要配得起來、引號不能落單。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { report, srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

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

/* 頂層匯出：名字、行號，與 export 在原始碼裡是第幾個字。一道 export 宣告好幾個名字的算一個；解構的沒有單獨的名字 */
function exportsOf(f) {
  const { src, code } = SRC[f];
  const out = [];
  for (const m of code.matchAll(/^export\s+(?:const|let|var|function|async function|class)\b[\s*]*([\w$]*)/gm)) {
    out.push({ file: f, name: m[1] || '（解構）', line: lineOf(src, m.index), at: m.index });
  }
  return out;
}
const ALL_EXPORTS = FILES.flatMap(exportsOf);

/* 一個檔裡的每一段註解：開頭與結尾在原始碼裡是第幾個字（結尾是註解後面的第一個字）。沒有結尾的算到檔尾 */
function commentsOf({ src, kind }) {
  const out = [];
  let from = kind.indexOf('m');
  while (from >= 0) {
    const block = src.startsWith('/*', from);
    const close = src.indexOf(block ? '*/' : LF, from + 2);
    const end = close < 0 ? src.length : close + (block ? 2 : 0);
    out.push({ start: from, end });
    from = kind.indexOf('m', end);
  }
  return out;
}
const COMMENTS = Object.fromEntries(FILES.map((f) => [f, commentsOf(SRC[f])]));

/*
 * 一個匯出上面有沒有緊鄰的說明。說明是一段 /** 開頭的區塊註解，自己開一行，最後一行就是 export 的上一行。
 * 所以只看 export 前面的最後一段註解：它後面到 export 只准有一個換行，它前面到行首只准有空白。
 */
function hasDoc({ file, at }) {
  const { src } = SRC[file];
  const last = COMMENTS[file].findLast(({ end }) => end < at);
  if (!last) return false;
  const between = src.slice(last.end, at);
  if (between.trim() || between.split(LF).length !== 2) return false;
  const lineStart = src.lastIndexOf(LF, last.start) + 1;
  return !src.slice(lineStart, last.start).trim() && /^\/\*\*(?!\/)/.test(src.slice(last.start, last.end));
}

/* 每一行歸一類：邏輯／內容／結構／註解／空白。量寬度的那一條只量邏輯與結構兩類（程式碼那半邊）。 */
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

/*
 * 一道 import 的最後一行，也就是寫著模組路徑的那一行。大括號裡的名單可以跨好幾行，
 * 所以從 import 開頭的那一行往下，找到第一個引號為止。傳進來的是骨架：名單裡的註解在骨架上是空白，註解裡寫了引號也不算。
 */
function importEnd(codeLines, start) {
  let end = start;
  while (end < codeLines.length - 1 && !/['"]/.test(codeLines[end])) end++;
  return end;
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

  test('掃得到 50 個模組與三百多個頂層匯出 —— 數字掉下去表示掃描器讀漏了', () => {
    assert.ok(FILES.length >= 50, `只掃到 ${FILES.length} 個模組`);
    assert.ok(ALL_EXPORTS.length >= 280, `只掃到 ${ALL_EXPORTS.length} 個頂層匯出`);
  });
});

/* ═══════════ 一、註解與 docstring ═══════════ */

describe('頂層匯出上面要有緊鄰的說明', () => {
  /*
   * 判準是「不讀程式碼就寫得出呼叫」：說明寫這個匯出是什麼、回傳什麼，或什麼時候用。
   * 只寫為什麼這樣算，讀的人還是不知道拿到的是倍率還是金額。
   * 只承認 /** 開頭的：編輯器在用到這個名字的地方顯示的是這一種，/* 開頭的與 // 的都不顯示。
   * 沒有別的檔在用的匯出不必補說明，把 export 拿掉（一鍵檢查的「沒有人用的匯出」那一項會報）。
   */
  test('每一個頂層匯出上面都緊鄰一段 /** */ 的說明（鎖 0）', () => {
    const bare = [];
    for (const one of ALL_EXPORTS) {
      if (hasDoc(one)) continue;
      const above = (SRC[one.file].raw[one.line - 2] || '').trim();
      bare.push(`${one.file}:${one.line} ${one.name}：上一行的結尾不是自己開一行的 /** */：${above.slice(0, 60) || '（空行）'}`);
    }
    assert.equal(bare.length, 0, report('頂層匯出上面沒有緊鄰的 /** */，補一句它是什麼、回傳什麼，或什麼時候用', bare));
  });
});

describe('R10 模組要有一段說明它是什麼', () => {
  /*
   * 章節橫幅（/* ═══ 季度結算 ═══ *\/ 那一行）不算說明 ——
   * 它只寫了標題。要求是 import 之後的第一個註解區塊至少三行，
   * 寫清楚「這個檔案是什麼、誰會用它」。一道 import 寫成幾行都整道略過。
   */
  test('每個模組的檔頭至少三行（鎖 0）', () => {
    const thin = [];
    for (const f of FILES) {
      const { raw, codeLines, kindLines } = SRC[f];
      let i = 0;
      for (; i < raw.length; i++) {
        if (!raw[i].trim()) continue;
        if (!/^import\s/.test(raw[i])) break;
        i = importEnd(codeLines, i);
      }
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
        if (kind[m.index] !== 'm') continue;              // 只處理註解裡的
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
   * import 的名單超過 120 欄，就在大括號裡換行。R10 與 module-headers.test.mjs 從檔案開頭往下找檔頭，
   * 一道 import 寫成幾行都整道略過。
   */
  test('沒有一行程式碼超過 120 顯示欄（鎖 0）', () => {
    const over = [];
    for (const f of FILES) {
      const kinds = lineKinds(f);
      const { raw } = SRC[f];
      kinds.forEach((k, i) => {
        if (k !== 'logic' && k !== 'structure') return;
        const w = displayWidth(raw[i]);
        if (w > 120) over.push(`${f}:${i + 1}：${w} 欄`);
      });
    }
    assert.equal(over.length, 0, report('程式碼行超過 120 顯示欄，折成幾行', over));
  });
});

describe('R19 縮排兩格、不用 tab', () => {
  /*
   * .editorconfig 定兩格，這一條是檢查它的那一道。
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
