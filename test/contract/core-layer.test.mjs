/*
 * 分層契約：src/core/ 是最底下那一層，它不准往上看。
 *
 * core/ 收的是「不讀 state、不畫一整頁」的那些檔案 —— util（數學、亂數、版面、
 * 色碼）、term（輸出緩衝、鍵盤、分頁、框線）、levels（L0~L10 的梯子）、
 * tables（常數與對照表）、agg（對手 agg 的加減與上限）。判準是這兩句，
 * 不是行數也不是「感覺很底層」。
 * rules.mjs 技術上也分得出層，但它是給玩家看的說明頁，所以它留在 src/ 平放。
 *
 * 為什麼要有這條測試：這個專案的循環 import 群組，有一半的邊長得一模一樣 ——
 * 一個大家都 import 的底層模組，為了一兩個小符號反過來 import 了上面的規則層。
 * core/ 的意義就是給那些小符號一個不用往上長的位置；一旦有人在 core/ 裡寫下
 * 一行指向 derive 或 state 的 import，這一層就沒了，而循環會長回來 ——
 * 不會有任何別的測試變紅。所以這一條是鎖 0 的。
 *
 * 掃法：import 目標寫在字串裡，classify() 的骨架會把字串內容一起挖空，
 * 所以路徑要從原始碼讀，再用 kind 確認那個位置真的是程式碼（不是註解裡
 * 順口提到的一行 import）。做法跟 style.test.mjs 的 R18 同一套。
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
    assert.ok(n >= 3, `core/ 裡只掃到 ${n} 行 import —— 掃描器瞎了，下面那條會恆真`);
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
      'core/ 是最底層，它往上抓東西就等於把規則層接回底下，循環會長回來：'
      + LF + '  ' + bad.join(LF + '  ')
      + LF + '要讀 state、或要呼叫規則層的東西，不屬於 core/。');
  });
});
