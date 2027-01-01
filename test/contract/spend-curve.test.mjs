import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 沒有選項、直接結算的錢：同一個基準數，扣的跟送的是同一筆。
 *
 *   SC1 repriceRun 不帶 mild   金框、傳奇、輿論、安全鏈、隱藏事件走這一條：扣 10 與進 10 都是 10 × giftInflation
 *   SC2 里程碑                  milestones.mjs 的 checkMilestones 自己換算，扣的與送的也都乘 giftInflation
 *   SC3 基準數與維運指數        這一檔挑來量的六則，扣錢的基準數是作者定的數（維也納 160、二十六小時 110、十萬年 20、
 *                               群眾包圍 40、罷工 28、量不準的尺 30；維也納選單第一項的 cost 等於它扣的）；
 *                               維運指數在能力 40 以下是 0.62、95 以上是 0.80，中間照直線
 *
 * 有選項的那幾條（mild 是 true 或 'wage'）由 option-cost.test.mjs「兩條支出曲線」檢查；
 * 行動的價（price()、trainCost）走 spendInflation，economy.test.mjs 檢查；
 * 決定型金框的選單價等於結算扣的錢，decide-events.test.mjs 的 D2 檢查。
 *
 * 開局資金 0，所以 money 就是實際動的錢（不帶浮點的差）；SC3 的 fx 直接跑、不經 repriceRun，量到的是基準幣值。
 * SC2 的探針：只剩一格沒過，能力等於那一格的 at、對齊等於能力（落差 0，判好的那一版），風險與安全債是 0；
 * 那一格好的那一版的 fx 暫時換成只動錢的一支（扣或進 10），跑完換回去。
 * SC3 的維運：tickEconomy 第一步就是結算維運、記進 state.acct 的「維運」，指數用那一筆反算
 * （維運 ＝ (3 ＋ 算力 × 0.42 ＋ 人才 × 0.045) × 3 × eraInflation^指數，economy.mjs 的 settleCashflow）。
 * checkMilestones 會畫那一頁，無人值守模式下直接返回，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

await import('../../src/registry.mjs');
const { eraInflation, giftInflation, repriceRun } = await import('../../src/derive.mjs');
const { MILESTONES, checkMilestones } = await import('../../src/milestones.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { PUBLIC_EVENTS } = await import('../../src/opinion.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');

const CAPS = [20, 50, 80];

describe('SC1 repriceRun 不帶 mild', () => {
  test('扣 10 與進 10 都是 10 × giftInflation（能力 20／50／80）', async () => {
    for (const cap of CAPS) {
      for (const sign of [-1, 1]) {
        const state = await makeState({ cap, money: 0 });
        state.log = [];
        repriceRun(state, () => { state.money += sign * 10; return ''; }, '金框');
        assert.equal(state.money, sign * 10 * giftInflation(state), `cap ${cap}：${sign < 0 ? '扣' : '進'}`);
      }
    }
  });
});

describe('SC2 里程碑', () => {
  test('扣的與送的都乘 giftInflation（只剩第一格沒過、判好的那一版）', async () => {
    const stone = MILESTONES[0];
    const keep = stone.good.fx;
    try {
      for (const sign of [-1, 1]) {
        stone.good.fx = (state) => { state.money += sign * 10; };
        const state = await makeState({ cap: stone.at, align: stone.at, risk: 0, debt: 0, money: 0 });
        for (const one of MILESTONES) state.milestones[one.key] = true;
        delete state.milestones[stone.key];
        const before = state.money;
        const good = state.goodMilestones || 0;
        await checkMilestones(state);
        assert.equal(state.goodMilestones || 0, good + 1, stone.key + ' 沒有判成好的那一版，探針壞了');
        assert.equal(state.money - before, sign * 10 * giftInflation(state), `${stone.key}：${sign < 0 ? '扣' : '進'}`);
      }
    } finally {
      stone.good.fx = keep;
    }
  });
});

describe('SC3 基準數與維運指數', () => {
  /* 跑一支 fx（基準幣值），回傳 money 動了多少 */
  const spent = async (fx) => {
    const state = await makeState({ cap: 95, money: 0 });
    state.log = [];
    fx(state, {});
    return state.money;
  };
  const historic = (id) => HISTORICS.find((one) => one.id === id);
  const opinion = (title) => PUBLIC_EVENTS.find((one) => one.t === title);

  test('六則的基準數照這一條寫死的表；維運的指數 0.62 起、能力 95 走到 0.80', async () => {
    const census = historic('computeCensus');
    const rows = [
      ['維也納那棟辦公樓', census.fx, -160],
      ['那二十六個小時', historic('quietHours').fx, -110],
      ['十萬年', historic('deepTime').fx, -20],
      ['群眾包圍了資料中心', opinion('群眾包圍了資料中心').fx, -40],
      ['全球性的罷工', opinion('全球性的罷工').fx, -28],
      ['量不準的尺', MILESTONES.find((one) => one.key === 'yardstick').good.fx, -30],
    ];
    for (const [name, fx, want] of rows) assert.equal(await spent(fx), want, name);
    assert.equal(census.decide[0].cost, 160, '維也納選單第一項的 cost 要等於它扣的');
    for (const [cap, want] of [[30, 0.62], [40, 0.62], [67.5, 0.71], [95, 0.80], [100, 0.80]]) {
      const state = await makeState({ cap, money: 1e9 });
      state.acct = {};
      state.log = [];
      const coef = (3 + state.compute * 0.42 + state.talent * 0.045) * 3;
      tickEconomy(state);
      const exp = Math.log(-state.acct['維運'] / coef) / Math.log(eraInflation(cap));
      assert.ok(Math.abs(exp - want) < 1e-9, `cap ${cap} 的維運指數是 ${exp}，要 ${want}`);
    }
  });
});
