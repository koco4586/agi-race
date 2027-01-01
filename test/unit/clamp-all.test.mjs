/*
 * clampAll() 要收的欄位，跟回歸測試要求「落在 0~100」的欄位，必須是同一組。
 *
 * 內容裡有兩百多處直接寫 state.mood -= 6 這種東西，全部靠 clampAll 收尾。
 * 漏掉一個欄位不會報錯，只會讓那個數字偶爾漏出去 —— 而儀表板照印，
 * 玩家看到的就是「民意 -15」。
 *
 * 所以這一條的 BOUNDED 寫的是 determinism.test.mjs 檢查的那一組，每一個都丟兩個
 * 違法值進去看 clampAll 收不收得住。兩邊是手抄的同一份名單，那邊加一欄，
 * 這邊要一起改。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

const { clampAll } = await import('../../src/derive.mjs');

/* 跟 test/regression/determinism.test.mjs 的「狀態值沒有跑到不合法的範圍」同一組 */
const BOUNDED = ['trust', 'reg', 'mood', 'board', 'talent'];
/* 這幾個只有下界 */
const FLOORED = { align: 0, cap: 0, debt: 0, compute: 1 };

describe('clampAll 收得住每一個有範圍的欄位', () => {
  for (const k of BOUNDED) {
    test(`${k} 掉到負的會被拉回 0`, async () => {
      const state = await makeState();
      state[k] = -30;
      clampAll(state);
      assert.equal(state[k], 0, `${k} 沒有被 clampAll 收住，停在 ${state[k]}`);
    });

    test(`${k} 衝過 100 會被壓回 100`, async () => {
      const state = await makeState();
      state[k] = 130;
      clampAll(state);
      assert.equal(state[k], 100, `${k} 沒有被 clampAll 收住，停在 ${state[k]}`);
    });
  }

  for (const [k, lo] of Object.entries(FLOORED)) {
    test(`${k} 有下界 ${lo}`, async () => {
      const state = await makeState();
      state[k] = -5;
      clampAll(state);
      assert.equal(state[k], lo, `${k} 沒有被拉回 ${lo}，停在 ${state[k]}`);
    });
  }
});
