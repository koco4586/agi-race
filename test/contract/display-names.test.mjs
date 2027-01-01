/*
 * 顯示層的詞彙表：色碼表的鍵，以及版面寬度 screenW。
 *
 * 這一節檢查的都是**靜音的壞法** —— 寫錯不會爆，也不會讓別的測試紅：
 *
 *   C.鍵      寫錯一個鍵拿到的是 undefined，於是畫面上印出字串 "undefined"，
 *             或者少關一次顏色、讓色碼漏到下一行。
 *             C.reset 尤其危險：同一張表裡還有 C.red 與 C.Red，
 *             而它做的是關掉顏色，不是任何一種紅。
 *
 *   screenW   唯一一個執行期會被重新指派的匯出（syncW() 依終端尺寸改它）。
 *             ESM 的具名 import 是活的，但**解構拿到的是當下那個值的副本**，
 *             之後 syncW() 改了也讀不到。連「算一次存成常數」都不行 ——
 *             那只是把快照換個形狀。要存就存成函式。
 *
 *             正確的寫法：
 *               const U = await import('../../src/core/util.mjs');
 *               const { C, strip } = U;      // 這些是常數，解構沒問題
 *               ... U.screenW - 8 ...        // 這個每次重讀
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { fixTerm, srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const ESC = String.fromCharCode(27);

/*
 * 原型是 null —— 掃描是拿識別字當鍵查這張表的，一般物件會讓 `toString`、
 * `constructor` 這些繼承來的名字查出一個函式，於是 `C.toString()` 這種寫法
 * 會被當成待改名的舊鍵。
 */
const RENAMED_KEYS = Object.assign(Object.create(null), {
  r: 'reset',
  gry: 'gray',
  b: 'bold',
});

/* 整張色碼表。左邊是鍵，右邊是 SGR 參數。 */
const PALETTE = [
  ['reset', '0'], ['bold', '1'],
  ['red', '31'], ['grn', '32'], ['yel', '33'], ['blu', '34'],
  ['mag', '35'], ['cyn', '36'], ['gray', '90'],
  ['Red', '91'], ['Grn', '92'], ['Yel', '93'], ['Blu', '94'],
  ['Mag', '95'], ['Cyn', '96'], ['Wht', '97'],
];

const FILES = srcFiles();
const lineOf = (src, i) => src.slice(0, i).split(LF).length;

describe('顯示層的詞彙表', () => {
  test('C 有 reset / gray / bold，而且還是原來那三串控制碼', async () => {
    const { C } = await import('../../src/core/util.mjs');
    assert.equal(C.reset, ESC + '[0m');
    assert.equal(C.gray, ESC + '[90m');
    assert.equal(C.bold, ESC + '[1m');
    const old = Object.keys(RENAMED_KEYS).filter((k) => C[k] !== undefined);
    assert.deepEqual(old, [], '舊的鍵還在：' + old.join(' '));
  });

  test('色碼表的其他鍵一個都沒變', async () => {
    const { C } = await import('../../src/core/util.mjs');
    for (const [k, sgr] of PALETTE) assert.equal(C[k], ESC + '[' + sgr + 'm', 'C.' + k);
    assert.deepEqual(Object.keys(C).sort(), PALETTE.map(([k]) => k).concat('gold').sort(),
      '色碼表的鍵變了 —— 要改的話先改這一條');
  });

  test('screenW 是 syncW() 在改的那個活繫結', async () => {
    const U = await import('../../src/core/util.mjs');
    assert.equal(typeof U.screenW, 'number');
    for (const [cols, w] of [[100, 96], [76, 74], [48, 46]]) {
      fixTerm(cols, 44);
      U.syncW();
      assert.equal(U.screenW, w, `終端 ${cols} 欄之後 screenW 應該是 ${w}`);
    }
    fixTerm(100, 44);
    U.syncW();
  });

  /*
   * screenW 是全專案唯一一個執行期會被重新指派的匯出。ESM 的具名 import 是活的，
   * 但**解構拿到的是當下那個值的副本**，之後 syncW() 改了也讀不到。
   * 拿抄來的值斷言或算版面上限的測試，只有剛好跑在預設寬度上才不會紅。
   *
   * 正確的寫法是把整個 namespace 留著，在用的那一刻才讀：
   *
   *   const U = await import('../../src/core/util.mjs');
   *   const { C, strip } = U;        // 這些是常數，解構沒問題
   *   ... U.screenW - 8 ...          // 這個每次重讀
   *
   * 連「算一次存成常數」都不行（const TAG_W = U.screenW - 8），那只是把快照
   * 換了個形狀。要存就存成函式。
   */
  test('沒有人解構 screenW（鎖 0）', () => {
    /* src/ 走整棵樹 —— 底下有五個資料夾，列名字的話下一個資料夾會安靜地漏掉。
       test/ 與 tools/ 的結構是固定的，照寫。 */
    const root = path.dirname(SRC_DIR);
    const targets = srcFiles().map((f) => ['src/' + f, path.join(SRC_DIR, f)]);
    for (const d of ['test', 'test/contract', 'test/unit', 'test/regression', 'tools']) {
      const dir = path.join(root, d);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.mjs'))) {
        targets.push([`${d}/${f}`, path.join(dir, f)]);
      }
    }
    const bad = [];
    for (const [label, p] of targets) {
      const src = fs.readFileSync(p, 'utf8');
      const { code } = classify(src);
      for (const m of code.matchAll(/\{[^{}]*\bscreenW\b[^{}]*\}\s*=/g)) {
        bad.push(`${label}:${lineOf(src, m.index)}`);
      }
    }
    assert.deepEqual(bad, [],
      '這幾處把 screenW 解構出來，拿到的是載入那一刻的快照：' + LF + '  ' + bad.join(LF + '  ')
      + LF + '改成留著 namespace，用的時候讀 U.screenW。');
  });

  /*
   * 只掃 C 的鍵。改名過的函式與變數不用掃 —— 舊名字沒有定義，寫回去就是
   * ReferenceError，整批測試會直接紅（實測 17 ~ 46 條）。鍵不一樣：
   * C 這個物件存在，少一個鍵只會拿到 undefined，沒有人會紅。
   */
  test('src/ 沒有人在讀 C 的舊鍵（鎖 0）', () => {
    const CKEY = /(?<![A-Za-z0-9_$.])C\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)/g;
    const bad = [];
    for (const f of FILES) {
      const src = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
      const { code, kind } = classify(src);
      CKEY.lastIndex = 0;
      let m;
      while ((m = CKEY.exec(code))) {
        if (!RENAMED_KEYS[m[1]] || kind[m.index] !== 'c') continue;
        bad.push(`${f}:${lineOf(src, m.index)} C.${m[1]} → C.${RENAMED_KEYS[m[1]]}`);
      }
    }
    assert.deepEqual(bad, [],
      '這些鍵不存在，讀到的是 undefined：' + LF + '  ' + bad.join(LF + '  '));
  });
});

/*
 * 同一個數字在儀表板、團隊頁、結局頁、結算句各叫各的，玩家沒有辦法把它們
 * 對起來，而且沒有任何東西會紅 —— 兩個名字都拼得出來、都印得出去。
 * 所以 RETIRED 把退役的名字列成禁用字，每個數字只留一個現行名，在 src/ 鎖 0。
 *
 * 兩種掃法，差別在那個詞有沒有別的用途：
 *
 *   掩蓋       也是敘事裡的動詞，所以只掃**當成標籤用**的那一種（後面接正負號）
 *   公眾情緒   只會拿來指 state.mood，整個詞直接禁掉，註解也算
 *
 * 字元類裡的 - 放第一個：[-+−] 是三個字面符號，[+-−] 是 U+002B 到 U+2212 的整段範圍。
 */
describe('一個數字只有一個名字', () => {
  const RETIRED = [
    [/掩蓋\s*[-+−]/g, '掩蓋 →「未爆彈」（儀表板上的那個名字）'],
    [/公開事故/g, '公開事故 →「事故紀錄」'],
    [/掩蓋未爆/g, '掩蓋未爆 →「未爆彈」'],
    [/公眾情緒/g, '公眾情緒 →「民意」（儀表板上的那個名字）'],
  ];

  test('退休的名字一個都不准回來（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      const src = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
      for (const [re, why] of RETIRED) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(src))) bad.push(`${f}:${lineOf(src, m.index)} ${why}`);
      }
    }
    assert.deepEqual(bad, [],
      '同一個計數器在別的地方叫別的名字：' + LF + '  ' + bad.join(LF + '  '));
  });
});
