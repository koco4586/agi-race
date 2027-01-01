/*
 * 那個國家計畫叫 dawn，而「遊戲狀態」叫 state。這裡檢查它們沒有混在一起。
 *
 * 底下每一條檢查的都是**靜音的壞法** —— 寫錯不會爆、不會讓別的測試紅：
 *
 *   欄位     `state.dawn` 寫成 `state.state` 是讀一個不存在的屬性，
 *            拿到 undefined，要到 `.base` 那一層才 TypeError，而那條路徑
 *            不一定每場都走到。
 *
 *   樣式鍵   timeline.mjs 查的是 `TL_STYLE[e.kind] || TL_STYLE.milestone`，
 *            查不到就安靜退回里程碑的圖示與分類名。畫面上只會表現成
 *            「那一條紀錄的圖示怪怪的」。
 *
 * `tl(state, kind, …)` 的 kind 是字串，所以改名工具掃不到它 ——
 * 最後一條把每一個寫死的 kind 都對回 TL_STYLE，讓漏改變成紅的。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
const lineOf = (src, i) => src.slice(0, i).split(LF).length;

/* 前／後第一個非空白字元 —— 判「這個識別字是不是站在屬性的位置上」。 */
const prevCh = (t, i) => { while (--i >= 0 && /\s/.test(t[i])); return i < 0 ? '' : t[i]; };
const nextCh = (t, i) => { while (i < t.length && /\s/.test(t[i])) i++; return t[i] || ''; };

/*
 * 屬性位置：`x.state`（成員存取），或 `{ …, state: … }`（物件字面值的鍵）。
 * 變數、參數、import 名單裡的 state 都不算 —— 遊戲狀態物件自己就叫這個，
 * 到處都是。展開運算子 `...state` 的前一個字元也是點，那是變數，排掉。
 */
function isPropertyPos(code, i, name) {
  const before = prevCh(code, i);
  const spread = code.slice(Math.max(0, i - 3), i) === '...';
  if (!spread && before === '.') return true;
  return nextCh(code, i + name.length) === ':' && (before === '{' || before === ',');
}

/*
 * tl() 的第二個參數寫死的 kind 字串。用 classify() 的 kind 陣列數括號與逗號
 * （字串裡的括號不算），再回原始碼把那一段裡的引號字面值撈出來。
 * 三元運算式（`bad ? 'dark' : 'milestone'`）會一次撈到兩個，兩個都要查得到。
 */
function tlKinds(src) {
  const { kind } = classify(src);
  const out = [];
  for (let at = src.indexOf('tl(state,'); at >= 0; at = src.indexOf('tl(state,', at + 1)) {
    if (kind[at] !== 'c') continue;
    if (/[A-Za-z0-9_$.]/.test(src[at - 1] || '')) continue;   // tlPaginate 之類的不是它
    let depth = 0, commas = 0, from = -1, i = at + 2;
    for (; i < src.length; i++) {
      if (kind[i] !== 'c') continue;
      const c = src[i];
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (--depth === 0) break; }
      else if (c === ',' && depth === 1 && ++commas === 1) from = i + 1;
      else if (c === ',' && depth === 1 && commas === 2) break;
    }
    if (from < 0) continue;
    const seg = src.slice(from, i);
    for (const m of seg.matchAll(/'([^']*)'/g)) out.push(m[1]);
  }
  return out;
}

describe('國家計畫的欄位與樣式鍵', () => {
  test('新局的欄位叫 dawn，沒有 state', async () => {
    const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
    const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    assert.ok(state.dawn && typeof state.dawn === 'object', 'newGame() 沒有造出 state.dawn');
    assert.equal(state.state, undefined, 'state.state 還在 —— 那是遊戲狀態的名字，不是它的');
    for (const k of ['name', 'cap', 'align', 'base', 'revealed', 'reportLevel', 'atrocities']) {
      assert.ok(k in state.dawn, 'state.dawn 少了欄位 ' + k);
    }
  });

  test('時間線樣式鍵叫 dawn，顯示名稱不動', async () => {
    const { TL_STYLE } = await import('../../src/core/tables.mjs');
    assert.ok(TL_STYLE.dawn, 'TL_STYLE 沒有 dawn 這個鍵');
    assert.equal(TL_STYLE.state, undefined, 'TL_STYLE.state 還在');
    assert.equal(TL_STYLE.dawn.n, '國家計畫', '顯示名稱不該跟著改');
  });

  test('每一個 tl() 寫死的 kind 都查得到 TL_STYLE', async () => {
    const { TL_STYLE } = await import('../../src/core/tables.mjs');
    const bad = [];
    for (const f of FILES) {
      for (const k of tlKinds(read(f))) {
        if (!TL_STYLE[k]) bad.push(f + " tl(state, '" + k + "', …)");
      }
    }
    assert.deepEqual(bad, [],
      '這些 kind 在 TL_STYLE 裡查不到，畫面上會安靜地退回里程碑圖示：'
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('src/ 的程式碼裡沒有屬性位置的 state（鎖 0）', () => {
    const IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/g;
    const bad = [];
    for (const f of FILES) {
      const src = read(f);
      const { code, kind } = classify(src);
      let m;
      IDENT.lastIndex = 0;
      while ((m = IDENT.exec(code))) {
        if (kind[m.index] !== 'c' || m[0] !== 'state') continue;
        if (isPropertyPos(code, m.index, 'state')) {
          bad.push(`${f}:${lineOf(src, m.index)} .state → .dawn`);
        }
      }
    }
    assert.deepEqual(bad, [],
      '這些地方把 state 當成屬性在讀寫，那個位置屬於國家計畫，應該是 dawn：'
      + LF + '  ' + bad.join(LF + '  '));
  });
});
