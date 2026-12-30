import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 自動玩家錢緊時照樣訓練（loop.mjs 的 tightTrain，MAINTENANCE『模擬 AI 的偏誤』）。
 *
 *   AT1 錢不到 2.2 次訓練那一段：L3 起、就緒度達標、安全債不過 30、錢還在 1.6 次訓練以上（恰好 1.6 次也算），
 *       行動選單按訓練；L2、錢 1.5 次、就緒度不到目標、安全債 31，任一條不成立就照舊去賺錢（推出產品或募資）
 *
 * 這一條是量尺（--sim、tools/balance.mjs 與回歸測試的自動玩家），玩家看不到；動了它十個數字跟著動、基準要換。
 * 走的是 loop.mjs 的 actionMenu：無人值守下 select() 照 policy 挑，回的是那一項的 id。
 */
enableAuto();

await import('../../src/registry.mjs');
const { actionMenu } = await import('../../src/loop.mjs');
const { readiness, trainCost } = await import('../../src/derive.mjs');
const { seedRng } = await import('../../src/core/util.mjs');

/* L3（能力 35）、對齊等於能力、安全債 10、錢是 k 次訓練；over 蓋在上面，錢最後照蓋完的那一份算 */
async function tight(k, over = {}) {
  const state = await makeState({ cap: 35, align: 35, debt: 10, ...over });
  state.money = trainCost(state) * k;
  return state;
}

/* 固定種子跑一次行動選單（不按訓練的那一支要抽 chance(0.55)） */
async function pick(state) {
  seedRng(7);
  return actionMenu(state);
}

describe('自動玩家錢緊時照樣訓練', () => {
  test('AT1 L3 起、就緒度達標、安全債不過 30、錢還在 1.6 次訓練以上就訓練；任一條不成立就去賺錢', async () => {
    for (const k of [1.6, 1.9, 2.19]) {
      assert.equal(await pick(await tight(k)), 'train', '錢 ' + k + ' 次訓練、L3、就緒度達標、安全債 10，應該按訓練');
    }
    const off = [
      ['L2（能力 25）', await tight(1.9, { cap: 25, align: 25 })],
      ['錢 1.5 次訓練', await tight(1.5)],
      ['就緒度不到目標（對齊是能力的一半）', await tight(1.9, { align: 17.5 })],
      ['安全債 31', await tight(1.9, { debt: 31 })],
    ];
    for (const [why, state] of off) {
      const got = await pick(state);
      assert.ok(got === 'deploy' || got === 'raise', why + '：應該去賺錢（推出產品或募資），按的是 ' + got);
    }
    assert.ok(readiness(off[2][1]) < 0.62, '就緒度那一格的探針要低於目標的下限 0.62');
  });
});
