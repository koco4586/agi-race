import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 兩頁解說：跨進 L1 拿到「對齊研究」、跨進 L2 拿到「紅隊演練」的那一季，
 * 各演一次「為什麼需要這件事」。
 *
 * 三件會安靜壞掉的事：
 *   1. 門檻漂開 —— 頁面的條件是另寫的一份，選單的 unlock 改了它不會跟著紅，
 *                  結果是解說頁寫一件玩家這一季按不到的事。這裡拿兩邊對跑
 *   2. 旗標    —— 一場各只演一次，能力掉回去再爬回來也不行
 *   3. 動到 state —— 純說明頁。動了一欄，平衡那十個數字就不再是純文案改寫
 *                    該有的樣子，而畫面上沒有任何徵兆
 *
 * 這一檔不呼叫 enableAuto()：AUTO 下 term.mjs 的 out() 是空操作，
 * 畫面一行都收不到，測試會安靜地通過（見 risk-reveal.test.mjs 的同一段）。
 */

const U = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { eventLines } = await import('../../src/screens.mjs');
const S = await import('../../src/safety.mjs');

T.setNoPause(true);

/* 四個一組：哪一頁、怎麼掛進迴圈、自己的旗標、選單上對應的那一個行動 */
const PAGES = [
  ['對齊研究', S.alignUnlockPage, S.checkAlignUnlock, 'alignSeen', 'align'],
  ['紅隊演練', S.redteamUnlockPage, S.checkRedteamUnlock, 'redteamSeen', 'redteam'],
];

/** 把一次 check 畫出來的行收起來（沒畫就是空陣列）。 */
async function draw(check, state) {
  T.capBegin();
  await check(state);
  return T.capEnd(null);
}

describe('解說頁跟它講的那個行動同一季出現', () => {
  for (const [name, , check, , actId] of PAGES) {
    test(`${name}：頁面的門檻跟選單的 unlock 是同一條`, async () => {
      const act = ACTIONS.find((a) => a.id === actId);
      assert.ok(act && act.unlock, `actions.mjs 找不到 ${actId} 或它沒有 unlock`);
      const bad = [];
      for (let cap = 0; cap <= 100; cap += 2) {
        const state = await makeState({ cap });
        const drew = (await draw(check, state)).length > 0;
        const open = act.unlock(state);
        if (drew !== open) bad.push(`cap ${cap}：解說頁 ${drew}，選單 ${open}`);
      }
      assert.deepEqual(bad, [], bad.join('\n  '));
    });
  }
});

describe('一場各只演一次', () => {
  for (const [name, , check, flag] of PAGES) {
    test(`${name}：解鎖前不畫、跨過去畫一次、掉回去再爬回來也不畫`, async () => {
      const state = await makeState({ cap: 5 });
      assert.equal((await draw(check, state)).length, 0, '解鎖之前就演了');
      assert.equal(state[flag], false);

      state.cap = 96;
      const lines = await draw(check, state);
      assert.ok(lines.length > 0, '跨過去那一季沒有演');
      assert.equal(state[flag], true);

      assert.equal((await draw(check, state)).length, 0, '同一場演了第二次');
      state.cap = 5;
      assert.equal((await draw(check, state)).length, 0, '掉回去又演了一次');
      state.cap = 96;
      assert.equal((await draw(check, state)).length, 0, '爬回來又演了一次');
    });
  }
});

describe('純說明頁：不動 state、不消耗亂數', () => {
  for (const [name, , check, flag] of PAGES) {
    test(`${name}：除了自己的旗標，state 一欄都不動`, async () => {
      const state = await makeState({ cap: 96 });
      const before = JSON.parse(JSON.stringify(state));
      await draw(check, state);
      assert.equal(state[flag], true, '這一頁根本沒有演，下面的比對沒有意義');
      const after = JSON.parse(JSON.stringify(state));
      delete before[flag];
      delete after[flag];
      assert.deepEqual(after, before, '解說頁動到了 state');
    });

    test(`${name}：一顆亂數都不抽`, async () => {
      U.seedRng(7);
      const expected = U.rand();
      U.unseedRng();

      const state = await makeState({ cap: 96 });
      U.seedRng(7);
      await draw(check, state);
      const got = U.rand();
      U.unseedRng();
      assert.equal(got, expected, '解說頁動了亂數流，整場的種子會位移');
    });
  }
});

describe('版面照金框那一欄', () => {
  for (const [name, page] of PAGES.map((p) => [p[0], p[1]()])) {
    test(`${name}：內文 26~35 行、一段全形空白縮排的引文、不給選項`, () => {
      const n = page.body.length;
      assert.ok(n >= 26 && n <= 35, `內文 ${n} 行，金框那一欄是 26~35 行`);
      assert.ok(page.body.some((line) => line.startsWith('　　')),
        '沒有一段全形空白（U+3000）縮排的引文 —— 那是這一頁的重心');
      assert.equal(page.opts, undefined, '解說頁不給選項');
      assert.ok(page.ref, '沒有考據行');
    });
  }

  test('沒有任何一行超過版面寬度', async () => {
    const state = await makeState({ cap: 96 });
    const over = [];
    for (const [name, page] of PAGES.map((p) => [p[0], p[1]()])) {
      eventLines(page, state, {}).forEach((line, i) => {
        const w = U.displayWidth(U.strip(line));
        if (w > U.screenW) over.push(`${name} #${i + 1}（${w} 欄）`);
      });
    }
    assert.deepEqual(over, [], over.join('\n  '));
  });
});

describe('考據行指著真的發生過的那件事', () => {
  test('對齊那一頁指著 CoastRunners，紅隊那一頁指著 Tay', () => {
    assert.match(S.alignUnlockPage().ref, /CoastRunners/);
    assert.match(S.redteamUnlockPage().ref, /Tay/);
  });
});
