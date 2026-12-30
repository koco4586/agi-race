import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

/*
 * 死欄位的煙霧偵測器。
 *
 * 這個專案的狀態物件有一百多個欄位，而且 JS 不會為「寫了沒人讀」報任何錯。
 * 死欄位的代價不是效能，是誤導：下一個人讀到 state.accordStage 會以為共管有階段記錄、
 * 照著它寫一段邏輯，然後發現那個數字永遠是 0。
 *
 * 這是正規表示式掃原始碼，不是真的 parser —— 跟 tools/check-modules.mjs 同一種
 * 東西，同一種限制：**它抓到的都是真的問題；它沒抓到不代表沒問題。**
 * 已知掃不到的三種：
 *   1. 動態存取（milestones.mjs 的 state[m.flag]、state[k] = v）
 *   2. 同名不同物件（r.cap / c.money 會被算成有人讀 state.cap / state.money）
 *   3. 不是掛在 state 上的子物件（state.dawn 底下的欄位走 st.xxx）
 * 所以它只往一個方向有效：報出來的就去看，沒報出來的不代表乾淨。
 */

const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');

const FILES = srcFiles();
const SRC = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(SRC_DIR, f), 'utf8')]));

/* newGame 自己那一大塊物件字面值是宣告，不是讀 —— 掃之前先切掉 */
const withoutDecl = (f) => (f === 'state.mjs'
  ? SRC[f].slice(0, SRC[f].indexOf('export function newGame'))
  : SRC[f]);

const WRITE = '(?:=[^=][^;\\n]*|\\+\\+|--|\\+=[^;\\n]*|-=[^;\\n]*|\\*=[^;\\n]*)';

/** 整個 src/ 裡，扣掉「對 state.k 自己的賦值敘述」之後，還有幾處提到 .k */
function readCount(k) {
  const drop = new RegExp('\\bstate\\.' + k + '\\s*' + WRITE, 'g');
  const hit = new RegExp('\\.' + k + '\\b', 'g');
  let n = 0;
  for (const f of FILES) n += (withoutDecl(f).replace(drop, '').match(hit) || []).length;
  return n;
}

/*
 * 刻意留著、還沒有人讀的欄位（棘輪，只准變短）。
 *
 * 現在是空的。要再往裡面加一筆之前先想清楚：這張名單是「還沒決定要怎麼辦」，
 * 不是「決定不辦」。
 */
const KNOWN_UNREAD = [];

describe('狀態欄位不能是死的', () => {
  test('newGame() 宣告的每個欄位都要有人讀', () => {
    const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    const keys = Object.keys(state);
    assert.ok(keys.length > 80, `只看到 ${keys.length} 個欄位，state.mjs 可能沒載對`);

    const dead = keys.filter((k) => readCount(k) === 0 && !KNOWN_UNREAD.includes(k));
    assert.deepEqual(dead, [],
      '這些欄位全 repo 沒有人讀，留著只會誤導下一個人：\n  ' + dead.join('\n  '));
  });

  test('直接長在 state 上的欄位也要有人讀', () => {
    /*
     * 不在 newGame 裡、由 state.x = … 現場長出來的欄位（state.raises 就是這樣來的）。
     * 賦值敘述要整句挖掉才算得準，否則 state.x = (state.x || 0) + 1 這種純計數器
     * 會自己讀自己，永遠測不出來。
     */
    const written = new Set();
    for (const f of FILES) {
      for (const m of SRC[f].matchAll(new RegExp('\\bstate\\.([A-Za-z_$][\\w$]*)\\s*' + WRITE, 'g'))) {
        written.add(m[1]);
      }
    }
    assert.ok(written.size > 40, `只掃到 ${written.size} 個被賦值的欄位，掃描器壞了`);

    const dead = [...written].filter((k) => readCount(k) === 0 && !KNOWN_UNREAD.includes(k)).sort();
    assert.deepEqual(dead, [],
      '這些欄位只被寫、從來沒被讀：\n  ' + dead.join('\n  '));
  });
});
