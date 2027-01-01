import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

/*
 * 業界動態（state.news）那一層有沒有被版面稽核掃到。
 *
 * 其他敘事都是靜態內容池，--audit 走一遍陣列就掃完了。state.news 不是 ——
 * 每一則都是季度結算的 tick 函式當場組出來的字串，所以掃法只能是「把那些
 * tick 跑起來，把組出來的每一則照結算頁渲染一次」。
 *
 * 這一條檢查的是**掃描清單的涵蓋率**，不是某一則的寬度：
 * src/ 裡每一個 state.news.push 的所在模組，都要在稽核取樣裡出現過。
 * 以後有人在新的模組裡推一則新聞，這裡會先紅 —— 不然新的那一層又是死角，
 * 而死角的症狀是「在寬終端上測起來完全正常」。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, strip } = U;
await import('../../src/registry.mjs');
const { collectNews } = await import('../../src/audit.mjs');
const { newsRows } = await import('../../src/screens.mjs');

const samples = collectNews();

describe('--audit 要掃得到業界動態', () => {
  test('取樣量足夠，而且每一則都帶著出處', () => {
    assert.ok(samples.length >= 40, `只取樣到 ${samples.length} 則，掃描器可能沒跑起來`);
    for (const n of samples) {
      assert.ok(typeof n.text === 'string' && n.text.length, '有一則是空的');
      assert.ok(typeof n.from === 'string' && n.from.endsWith('.mjs'), '有一則沒有出處');
    }
  });

  test('每一個會推新聞的模組都在取樣裡', () => {
    const files = srcFiles();
    const pushers = files.filter((f) =>
      /\bstate\.news\.push\b/.test(fs.readFileSync(path.join(SRC_DIR, f), 'utf8')));
    assert.ok(pushers.length >= 5, `只找到 ${pushers.length} 個推新聞的模組，掃描器壞了`);

    const covered = new Set(samples.map((n) => n.from));
    const missing = pushers.filter((f) => !covered.has(f)).sort();
    assert.deepEqual(missing, [],
      '這些模組會推業界動態，但稽核的取樣跑不到它們：\n  ' + missing.join('\n  '));
  });

  test('取樣到的每一則，照結算頁渲染出來都不超寬', () => {
    const over = [];
    for (const cols of [46, 62, 74, 98]) {
      process.env.COLS = String(cols);
      U.syncW();
      for (const n of samples) {
        for (const l of newsRows(n.text, U.screenW - 8)) {
          if (displayWidth(strip(l)) > U.screenW) over.push(`${cols} 欄終端　${displayWidth(strip(l))} 欄　${strip(l).slice(0, 40)}`);
        }
      }
    }
    delete process.env.COLS;
    U.syncW();
    assert.deepEqual(over.slice(0, 6), [], `${over.length} 行超寬`);
  });

  test('結算頁與稽核共用同一份渲染 —— 前綴寬度不准各寫一次', () => {
    /*
     * refs.mjs 與 audit.mjs 那一對同功能的版面邏輯，有一次只改了一邊，
     * 於是量到的不是玩家看到的。這一層不要再走同一條路。
     */
    const src = fs.readFileSync(path.join(SRC_DIR, 'audit.mjs'), 'utf8');
    assert.ok(/newsRows/.test(src), '--audit 自己又寫了一份業界動態的前綴');

    const rows = newsRows('短短一則', 60);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].startsWith('   '), '第一行的前綴不對');
    const many = newsRows('長長一則'.repeat(20), 20);
    assert.ok(many.length > 1);
    assert.ok(many[1].startsWith('     '), '續行沒有縮到點號後面');
  });
});
