import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 行動的 run 真的跑得起來，而且各欄往該動的方向動。
 *
 *   遊說        監管過了 UNLOCK_LOBBY_REG 的中局按一次：監管降、信任降、董事會升、爭議決策升、
 *               付了錢、寫了 log。只鎖方向，不鎖數字
 *   全部行動    registry 接完之後 ACTIONS 裡每一個有 run 的行動，在一個每一項都按得下去的中局上
 *               （loop.mjs 的 actionItems 畫得出來、不是灰項），十二顆種子各跑一次：不丟例外，而且動了 state
 *
 * 遊說只有這裡檢查得到：loop.mjs 的 autoChoice 從不按它，--sim 與 tools/balance.mjs 都跑不到那一支。
 *
 * 這一檔要 enableAuto()：招募、公開呼籲與共管簽署的 run 會停在 select()，無人值守下它自己挑。
 * 公開呼籲四條分支各自的方向在 appeal-branches.test.mjs（不開 AUTO，用數字鍵驅動）。
 */
enableAuto();

const U = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { ACTIONS, UNLOCK_LOBBY_REG } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const RUNNABLE = ACTIONS.filter((one) => typeof one.run === 'function');

/* 每一項都按得下去的中局：能力 L4、世界 L3、監管過了遊說的門檻、國家計畫已經揭露、共管談到一半、錢夠。 */
async function midGame() {
  const state = await makeState({ cap: 40, reg: 44, worldLevel: 3, money: 1e6, board: 60, accord: 30 });
  state.dawn.revealed = true;
  state.dawn.cap = 40;
  state.log = [];
  return state;
}

/* 在固定種子下跑一次 run，連 async 的一起等完 */
async function runSeeded(action, state, seed) {
  U.seedRng(seed);
  try {
    await action.run(state);
  } finally {
    U.unseedRng();
  }
}

describe('遊說放寬監管', () => {
  const LOBBY = ACTIONS.find((one) => one.id === 'lobby');

  test('中局按一次：監管降、信任降、董事會升、爭議決策升、付了錢、寫了 log', async () => {
    assert.ok(LOBBY, '找不到遊說這個行動');
    const bad = [];
    for (const seed of SEEDS.slice(0, 4)) {
      const state = await makeState({ reg: UNLOCK_LOBBY_REG + 24, board: 50 });
      state.log = [];
      assert.ok(LOBBY.unlock(state), '探針的監管沒有過遊說的門檻');
      const before = { reg: state.reg, trust: state.trust, board: state.board, sins: state.sins, money: state.money };
      await runSeeded(LOBBY, state, seed);
      const moved = [
        ['監管', state.reg < before.reg],
        ['公眾信任', state.trust < before.trust],
        ['董事會信心', state.board > before.board],
        ['爭議決策', state.sins > before.sins],
        ['資金', state.money < before.money],
        ['log', state.log.length > 0],
      ];
      for (const [name, ok] of moved) if (!ok) bad.push(`種子 ${seed}：${name}的方向不對`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('每一個有 run 的行動', () => {
  test('registry 接完的完整名單：出口管制與共管都在', () => {
    const ids = RUNNABLE.map((one) => one.id);
    for (const id of ['lobby', 'appeal', 'export', 'accord']) assert.ok(ids.includes(id), `名單裡沒有 ${id}`);
  });

  test('中局探針上每一項都在選單上、不是灰項', async () => {
    const items = actionItems(await midGame());
    const bad = [];
    for (const action of RUNNABLE) {
      const item = items.find((it) => it.value === action.id);
      if (!item) bad.push(`${action.id}：不在選單上`);
      else if (item.disabled) bad.push(`${action.id}：是灰項（${item.reason}）`);
    }
    assert.deepEqual(bad, [], '探針壞了：\n  ' + bad.join('\n  '));
  });

  test('十二顆種子各跑一次：不丟例外，而且動了 state', async () => {
    const bad = [];
    for (const action of RUNNABLE) {
      for (const seed of SEEDS) {
        const state = await midGame();
        const before = JSON.stringify(state);
        try {
          await runSeeded(action, state, seed);
        } catch (err) {
          bad.push(`${action.id} 種子 ${seed}：丟了 ${err && err.message}`);
          continue;
        }
        if (JSON.stringify(state) === before) bad.push(`${action.id} 種子 ${seed}：state 一欄都沒動，log 也是空的`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});
