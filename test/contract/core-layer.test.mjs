/*
 * 分層契約：src/core/ 是最底下那一層，它不准往上看。
 *
 * core/ 收的是「不讀 state、不畫一整頁」的那些檔案 —— util（數學、亂數、版面、
 * 色碼）、term（輸出緩衝、鍵盤、分頁、框線）、levels（L0~L10 的梯子）、
 * tables（常數與對照表）、agg（對手 agg 的加減與上限）。判準是這兩句，
 * 不是行數也不是「感覺很底層」。
 * rules.mjs 技術上也分得出層，但它是給玩家看的說明頁，所以它留在 src/ 平放。
 *
 * 為什麼要有這條測試：規則層的每一支都可能 import core/，core/ 反過來 import 規則層，多半就是一個循環。
 * 不是循環的時候（例如 core/term.mjs 去 import derive.mjs），modules.test.mjs 檢查循環的那一條照樣通過，
 * 會失敗的只有這一條，而 core/ 已經不是最底下那一層。底層也要用的常數、查表與純函式，搬進 core/。
 *
 * 掃法：import 目標寫在字串裡，classify() 的骨架會把字串內容一起挖空，
 * 所以路徑要從原始碼讀，再用 kind 確認那個位置真的是程式碼（不是註解裡
 * 順口提到的一行 import）。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const CORE_DIR = path.join(SRC_DIR, 'core');
const FILES = fs.existsSync(CORE_DIR)
  ? fs.readdirSync(CORE_DIR).filter((f) => f.endsWith('.mjs')).sort()
  : [];
const read = (f) => fs.readFileSync(path.join(CORE_DIR, f), 'utf8');
const lineOf = (src, i) => src.slice(0, i).split(LF).length;

/** 一個 core/ 檔案裡，真正在程式碼位置上的 import 目標（含行號）。 */
function importPaths(f) {
  const src = read(f);
  const { kind } = classify(src);
  const out = [];
  for (const m of src.matchAll(/^import\s[^;]*?'([^']+)';$/gm)) {
    if (kind[m.index] !== 'c') continue;
    out.push({ spec: m[1], line: lineOf(src, m.index) });
  }
  return out;
}

describe('src/core/ 只准往下看', () => {
  test('掃得到 core/ 的檔案與它們的 import —— 空掃證明不了任何事', () => {
    assert.ok(FILES.length >= 3,
      `src/core/ 只有 ${FILES.length} 個 .mjs —— 最底層那一層不見了`);
    const n = FILES.reduce((a, f) => a + importPaths(f).length, 0);
    assert.ok(n >= 3, `core/ 裡只掃到 ${n} 行 import —— 掃描器讀漏了，下面那條會恆真`);
  });

  test('core/ 的檔案只准 import 同在 core/ 的東西（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      for (const { spec, line } of importPaths(f)) {
        if (spec.startsWith('node:')) continue;              // 內建模組不算往上
        /* 相對於 src/core/ 解析：'./util.mjs' → core/util.mjs */
        const target = path.posix.normalize('core/' + spec.replace(/^\.\//, ''));
        if (target.startsWith('core/')) continue;
        bad.push(`core/${f}:${line} → ${spec}`);
      }
    }
    assert.deepEqual(bad, [],
      'core/ 是最底層，只准 import core/ 的模組與 node: 內建的模組：'
      + LF + '  ' + bad.join(LF + '  ')
      + LF + '要讀 state、或要呼叫規則層的東西，不屬於 core/。');
  });
});
