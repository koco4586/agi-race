import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, fixTerm, makeState, playSeeded } from '../helpers.mjs';

/*
 * 魯莽玩家的旗標 state.reckless，與 Signatory 的關係分數讀「對齊與可解釋性研究」按過的次數。
 *
 * 檢查的是：
 *   旗標的邊界 —— memory.mjs 的 recomputeReckless：state.turn 到了 RECKLESS_FROM（12）、state.acts.align 是 0
 *     （acts 不在當 0）就是 true，按過一次就是 false；只看次數，不看 alignInvest（紅隊演練也加它）；newGame 是 false；
 *   五格兩版 —— 長明三格升級、長明拜訪第一則、Antecessor 第二級，reckless 是 true 與 false 印出來的內文不一樣，
 *     44 與 96 欄每一行都不超寬（畫法照 --audit：bodyOf 解開、wrap 到 screenW - 6、前面三格縮排）；
 *   Signatory 的分數多一項 6 × min(次數, 10) − 30：0 / 5 / 10 / 15 次各差 −30 / 0 / +30 / +30，另外三家不讀次數；
 *   迴圈真的每季重算 —— TGT（loop.mjs 自動玩家的對齊準備度門檻）設 0，自動玩家整場不按對齊研究，終局 reckless 是 true。
 *
 * 最後一組跑一整場，所以 enableAuto() 要在任何 src 模組載入之前。
 */
enableAuto();

await import('../../src/registry.mjs');
const U = await import('../../src/core/util.mjs');
const { displayWidth, syncW, wrap } = U;
const { RECKLESS_FROM, actCount, recomputeReckless } = await import('../../src/memory.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { relScore } = await import('../../src/rivals.mjs');
const { bodyOf } = await import('../../src/screens.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');

/* 一局的狀態，turn 與 acts 換成指定的；alignInvest 給 6，跟次數對不上，讀錯欄位就分得出來。 */
const at = (turn, acts) => Object.assign(newGame(COMPANY_BY_KEY.garage, DIFFS.normal), { turn, acts, alignInvest: 6 });
/* 重算一次，回傳旗標。 */
const flag = (state) => {
  recomputeReckless(state);
  return state.reckless;
};

describe('旗標的邊界', () => {
  test('newGame 是 false；RECKLESS_FROM 是 12', () => {
    assert.equal(newGame(COMPANY_BY_KEY.garage, DIFFS.normal).reckless, false);
    assert.equal(RECKLESS_FROM, 12);
  });

  test('turn 12 起、對齊研究按過 0 次是 true；turn 11 或按過一次是 false', () => {
    assert.equal(flag(at(12, { align: 0 })), true, 'turn 12、0 次');
    assert.equal(flag(at(11, { align: 0 })), false, 'turn 11、0 次');
    assert.equal(flag(at(12, { align: 1 })), false, 'turn 12、1 次');
  });

  test('每次重算照當下的次數：中途按了一次，下一次重算就回到 false', () => {
    const state = at(30, { align: 0 });
    assert.equal(flag(state), true);
    state.acts.align = 1;
    assert.equal(flag(state), false);
  });

  test('acts 不在的時候當 0 次', () => {
    assert.equal(flag(at(20, undefined)), true);
  });
});

/* 五格：長明三格升級、長明拜訪第一則、Antecessor 第二級。 */
const CELLS = [
  ...['cm_l1', 'cm_l2', 'cm_l3', 'aur_l2'].map((id) => RIVAL_EVENTS.find((cell) => cell.id === id)),
  RIVAL_VISITS.find((cell) => cell.id === 'cm_visit1'),
];

/* 一格在目前欄數下的內文，照 --audit 的畫法：每一段 wrap 到 screenW - 6，前面三格縮排。 */
const rows = (cell, state) =>
  bodyOf(cell.b, state, {}).flatMap((para) => wrap(para, U.screenW - 6).map((row) => '   ' + row));

describe('五格兩版', () => {
  test('reckless 是 true 與 false 的內文不一樣，44 與 96 欄每一行都不超寬', async () => {
    assert.equal(CELLS.filter(Boolean).length, 5, '前提：五格都找得到');
    /* 側寫「蓋起來」8 次，第三級一般版那一支（cover >= 8）也印 */
    const plain = await makeState({ reckless: false, marks: { cover: 8 } });
    const reckless = await makeState({ reckless: true, marks: { cover: 8 } });
    for (const [cols, width] of [[46, 44], [98, 96]]) {
      fixTerm(cols, 44);
      syncW();
      try {
        assert.equal(U.screenW, width, '前提：版面寬度');
        for (const cell of CELLS) {
          const one = rows(cell, plain);
          const other = rows(cell, reckless);
          assert.notDeepEqual(one, other, `${cols} 欄：${cell.id} 兩版印出來一樣`);
          for (const line of [...one, ...other]) {
            assert.ok(displayWidth(line) <= width, `${cell.id} ${width} 欄的頁上有一行 ${displayWidth(line)} 欄：${line}`);
          }
        }
      } finally {
        fixTerm(100, 44);
        syncW();
      }
    }
  });
});

describe('Signatory 的分數讀對齊研究次數', () => {
  /* 側寫分：open 10 × 2 + invite 2 × 6 + mend 3 × 4 − cover 1 × 4 = 40 */
  const BASE = 40;
  const probe = (align) => makeState({
    marks: { open: 10, invite: 2, mend: 3, cover: 1 }, valTier: 1, osOpen: 20, openReports: 1,
    acts: { align },
  });

  test('0 / 5 / 10 / 15 次：−30 / 0 / +30 / +30', async () => {
    const got = [];
    for (const align of [0, 5, 10, 15]) got.push(relScore(await probe(align), 'covenant'));
    assert.deepEqual(got, [BASE - 30, BASE, BASE + 30, BASE + 30]);
  });

  test('另外三家不讀次數：0 次與 15 次一樣', async () => {
    const none = await probe(0);
    const many = await probe(15);
    for (const key of ['helion', 'changming', 'aurelian']) {
      assert.equal(relScore(many, key), relScore(none, key), key);
    }
  });
});

describe('迴圈每季重算', () => {
  test('整場不按對齊研究的自動玩家，終局 reckless 是 true', async () => {
    process.env.TGT = '0';
    try {
      const { s } = await playSeeded(1);
      assert.equal(actCount(s, 'align'), 0, '前提：整場沒按過對齊研究');
      assert.ok(s.turn - 1 >= RECKLESS_FROM, `前提：最後一次重算在 turn ${s.turn - 1}，到了 ${RECKLESS_FROM}`);
      assert.equal(s.reckless, true);
    } finally {
      delete process.env.TGT;
    }
  });
});
