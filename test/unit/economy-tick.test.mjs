import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 一季的經濟結算（economy.mjs 的 tickEconomy）裡兩段自己會動的東西：
 *
 *   自主研究   開著的每一季，季末安全債比關著多 —— 它自己在跑，欠帳也自己在長
 *   監管衰減   每一季自己往下掉，監管越重掉得越多 —— 產業的反推
 *
 * 兩段都沒有匯出，從 tickEconomy 外面量。同一支裡另外會碰安全債或監管的，量的時候一律關掉
 * （都是 newGame 的預設值）：
 *
 *   takeoffTick   起飛之後每季加安全債、讓監管隨機走          takeoff false，能力在 TAKEOFF 底下
 *   runSiphon     抽到的研究員帶 debtCut；自主研究那一擲       deanSiphon false
 *                 多抽的一個亂數會換掉抽到誰
 *   decayQuarter  安全債先扣名冊的 debtCut、最後乘 0.97       名冊是空的，量到的是自主研究那一筆乘 0.97
 *
 * 量級的區間是設計意圖，開在現值的一半到兩倍：調係數過得去，打掉一個數量級會紅。
 */

const { tickEconomy } = await import('../../src/economy.mjs');
const { seedRng, unseedRng } = await import('../../src/core/util.mjs');
const { TAKEOFF } = await import('../../src/storylines/takeoff.mjs');

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/* 跑一季 tickEconomy：沒起飛、沒有虹吸、沒有磐石、沒有排好的機櫃，其餘照 over。 */
async function quarter(seed, over) {
  const state = await makeState({ takeoff: false, deanSiphon: false, patron: false, buildQ: 0, ...over });
  seedRng(seed);
  try { tickEconomy(state); } finally { unseedRng(); }
  return state;
}

describe('自主研究：它自己在跑，欠帳也自己在長', () => {
  test('開著的每一季，季末安全債都比關著多 0.6~2.4（設計意圖：每季一點出頭的欠帳；現值 +1.2，季末乘 0.97 之後 1.164）',
    async () => {
      for (const cap of [50, 62]) {
        for (const seed of SEEDS) {
          const on = await quarter(seed, { cap, autoResearch: true });
          const off = await quarter(seed, { cap, autoResearch: false });
          assert.ok(on.cap > off.cap, `能力 ${cap}、種子 ${seed}：開著的那一份能力沒有多漲，自主研究沒跑，這條測不出東西`);
          assert.ok(on.cap < TAKEOFF && !on.takeoff, `能力 ${cap}、種子 ${seed}：起飛了，這條測不出東西`);
          const more = on.debt - off.debt;
          assert.ok(more >= 0.6 && more <= 2.4, `能力 ${cap}、種子 ${seed}：開著比關著多 ${more}`);
        }
      }
    });
});

describe('監管每季自己往下掉，越重掉得越多', () => {
  const REGS = [10, 30, 50, 70, 90];
  const drop = async (reg) => reg - (await quarter(1, { cap: 50, reg })).reg;

  test('每一季都往下掉；已經是 0 的留在 0', async () => {
    for (const reg of REGS) {
      const fell = await drop(reg);
      assert.ok(fell > 0, `監管 ${reg} 的那一季沒有往下掉（變化 ${-fell}）`);
    }
    assert.equal((await quarter(1, { cap: 50, reg: 0 })).reg, 0, '監管 0 的那一季變了');
  });

  test('監管越重，那一季掉得越多', async () => {
    let prev = -Infinity;
    for (const reg of REGS) {
      const fell = await drop(reg);
      assert.ok(fell > prev, `監管 ${reg} 掉 ${fell}，沒有比低一格的 ${prev} 多`);
      prev = fell;
    }
  });

  test('量級：監管 10 那一季掉 0.5~2.2、監管 90 那一季掉 3.7~15（設計意圖：輕的時候每季掉一點，重的時候產業反推好幾倍；現值 1.08 / 7.48）',
    async () => {
      const low = await drop(10);
      const high = await drop(90);
      assert.ok(low >= 0.5 && low <= 2.2, `監管 10 那一季掉 ${low}`);
      assert.ok(high >= 3.7 && high <= 15, `監管 90 那一季掉 ${high}`);
    });
});
