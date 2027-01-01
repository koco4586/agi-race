/*
 * 「這一季的選單上有哪幾項」只能有一份實作。
 *
 * loop.mjs（玩家看到的）、audit.mjs（量版面的）、preview.mjs（截圖用的）
 * 畫的是同一個選單。actions.mjs 的 visibleActions() 那一行條件只要有第二份，
 * 改了其中一邊，量到的就不是玩家看到的那一個選單，而且不會有任何錯誤訊息。
 * 選單項數還會再往下傳給 menuBudget()，所以寫漏一份的代價是
 * 儀表板在某些終端高度被 paint() 從上面截掉幾行。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeState, srcFiles, SRC_DIR } from '../helpers.mjs';

await import('../../src/registry.mjs');
const { ACTIONS, visibleActions } = await import('../../src/actions.mjs');

const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

describe('行動選單的顯示條件只有一份', () => {
  /* 三支都會把 ACTIONS 畫成同一個選單，所以三支都要走同一個入口 */
  const DRAWERS = ['loop.mjs', 'audit.mjs', 'preview.mjs'];

  /*
   * 共用的入口是 loop.mjs 的 actionItems()，連項目本身也只有一份。
   * 只共用 visibleActions() 不夠：「哪些行動看得見」一份，但「每一項長什麼樣」
   * 各寫各的，稽核那一份就會一律寫 disabled: false —— 於是
   * 「✗ 資金不足（需 …）」沒有任何東西看過，裡面印的還是沒換算的內部百萬數。
   */
  test('每一支畫行動選單的程式都走 actionItems()', () => {
    const missing = DRAWERS.filter((f) => !/\bactionItems\(/.test(read(f)));
    assert.deepEqual(missing, [],
      '這些檔案畫了行動選單卻沒走共用的那一支：' + missing.join('、'));
  });

  test('沒有人自己組一份選單項目', () => {
    const own = DRAWERS.filter((f) => f !== 'loop.mjs' &&
      /visibleActions\([^)]*\)\s*\n?\s*\.map\(/.test(read(f)));
    assert.deepEqual(own, [],
      '這些檔案自己把 ACTIONS 攤成了選單項目：' + own.join('、'));
  });

  test('沒有人自己再過濾一次 ACTIONS', () => {
    const own = DRAWERS.filter((f) => /ACTIONS\s*\n?\s*\.?filter\(/.test(read(f)));
    assert.deepEqual(own, [],
      '這些檔案自己寫了一份過濾條件：' + own.join('、'));
  });

  /*
   * 讀 action.unlock 本身是可以的（loop.mjs 的解鎖通知就要讀它）——
   * 不准的是「再用它過濾出一份選單」。第四份抄本就是這樣長出來的。
   */
  test('沒有第二個地方用鎖定欄位過濾出一份選單', () => {
    const files = srcFiles();
    const leaks = files.filter((f) => f !== 'actions.mjs' &&
      /\.filter\([^\n]*\.(?:unlock|hideLocked)\b/.test(read(f)));
    assert.deepEqual(leaks, [],
      '這些檔案自己用鎖定欄位過濾了一份選單：' + leaks.join('、'));
  });
});

describe('visibleActions() 的語意', () => {
  test('沒有 unlock 的行動永遠在選單上', async () => {
    const state = await makeState({ cap: 5, turn: 1 });
    const free = ACTIONS.filter((a) => !a.unlock).map((a) => a.id);
    const shown = visibleActions(state).map((a) => a.id);
    for (const id of free) assert.ok(shown.includes(id), `「${id}」沒有鎖，卻不在選單上`);
  });

  test('unlock 不成立就整項不出現；成立就出現', async () => {
    const locked = await makeState({ cap: 62 });          // dawn.revealed 還是 false
    const open = await makeState({ cap: 62 });
    open.dawn.revealed = true;
    const a = ACTIONS.find((x) => x.id === 'export');
    assert.ok(a && a.unlock, '出口管制應該掛著 unlock');
    assert.ok(!visibleActions(locked).includes(a), '條件不成立時應該整項消失');
    assert.ok(visibleActions(open).includes(a), '條件成立時應該出現');
  });

  test('「暫時不能按」不等於「還不存在」—— can 不會讓項目消失', async () => {
    /* worldLevel / reg 給足，讓這一條只量 can 那一側 */
    const state = await makeState({ cap: 40, worldLevel: 4, reg: 60, board: 5, appealCooldown: 3 });
    const shown = visibleActions(state).map((a) => a.id);
    assert.ok(shown.includes('raise'), '董事會信心太低只是按不下去，不該從選單上消失');
    assert.ok(shown.includes('appeal'), '呼籲的冷卻只是按不下去，不該從選單上消失');
  });
});
