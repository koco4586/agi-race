import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm } from '../helpers.mjs';

/*
 * 估值只算每季都會進來的授權收入：推出產品的一次性進帳不算，算進去的話估值會在進帳那一季暴漲、滑出平均那一季又掉一截。
 *
 *   VL1  derive.mjs 的 licenseRevenue 就是季末結算入帳的那一筆授權收入（分類帳的「營收」、state.lastLicense、licHist 最後一格）；
 *        開局那一季（licHist 還是空的）估值的營收那一塊已經算進這一季的授權收入；推出產品那一季的一次性進帳進 revHist／revQ、
 *        不進 licHist／licQ，估值不讀全部營收的那三個欄位；儀表板營收那一欄照舊印 revQ（全部營收的近四季平均）
 *
 * 一季照 loop.mjs 的順序走：季初 lastCapGain、lastRevenue 歸零 → 那一季按的行動 → economy.mjs 的 tickEconomy。
 * 推出產品跑 actions.mjs 那一項的 run 本身。亂數用 seedRng 釘住，跑完 unseedRng。
 */

const U = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { licenseRevenue, valuation } = await import('../../src/derive.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { REV_LABEL, header } = await import('../../src/dashboard.mjs');

const deploy = ACTIONS.find((a) => a.id === 'deploy');
const mean = (list) => list.reduce((a, v) => a + v, 0) / list.length;

/* 一季：分類帳從空的記起；act 是那一季按的行動。回傳季末結算之前量到的這一季授權收入 */
function quarter(state, act) {
  state.acct = {};
  state.lastCapGain = 0;
  state.lastRevenue = 0;
  if (act) act(state);
  const lic = licenseRevenue(state);
  tickEconomy(state);
  return lic;
}

/* 這一季入帳的授權收入就是 lic：分類帳、lastLicense、licHist 最後一格三處同一個數 */
function booked(state, lic, when) {
  assert.equal(state.acct['營收'], lic, when + '：分類帳的營收不是 licenseRevenue');
  assert.equal(state.lastLicense, lic, when + '：lastLicense 不是 licenseRevenue');
  assert.equal(state.licHist.at(-1), lic, when + '：licHist 最後一格不是這一季的授權收入');
  assert.equal(state.licQ, mean(state.licHist), when + '：licQ 不是 licHist 的平均');
}

describe('VL1 估值只算每季都會進來的授權收入', () => {
  test('VL1 開局那一季窗還是空的，估值已經算進這一季的授權收入', () => {
    U.seedRng(12);
    try {
      /* 開局那一季：窗是空的，估值的營收那一塊照這一季會進來的授權收入算 */
      const open = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
      assert.equal(open.licQ, 0, '開局 licQ 不是 0');
      assert.deepEqual(open.licHist, [], '開局 licHist 不是空的');
      const lic0 = licenseRevenue(open);
      assert.ok(lic0 > 0, '開局那一季沒有授權收入');
      assert.equal(valuation(open), valuation({ ...open, licQ: lic0 }), '開局那一季的估值不是照這一季的授權收入算');
      assert.ok(valuation(open) > valuation({ ...open, licQ: lic0 / 2 }), '開局那一季的估值沒有算進授權收入');
    } finally {
      U.unseedRng();
    }
  });

  test('VL1 licenseRevenue 就是季末結算入帳的那一筆授權收入', () => {
    U.seedRng(12);
    try {
      /* 沒推出產品的三季與推出產品那一季，入帳的都是 licenseRevenue */
      const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
      state.cap = 15;
      for (let i = 1; i <= 3; i++) booked(state, quarter(state), '第 ' + i + ' 季');
      const lic = quarter(state, (st) => deploy.run(st));
      booked(state, lic, '推出產品那一季');
    } finally {
      U.unseedRng();
    }
  });

  test('VL1 推出產品的一次性進帳只進全部營收，不進估值', () => {
    U.seedRng(12);
    try {
      /* 沒推出產品的三季：兩個窗一樣 */
      const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
      state.cap = 15;
      for (let i = 1; i <= 3; i++) quarter(state);
      assert.deepEqual(state.revHist, state.licHist, '沒推出產品的季，全部營收跟授權收入不是同一份');

      /* 推出產品那一季：一次性進帳進全部營收的窗，不進授權收入的窗 */
      const lic = quarter(state, (st) => deploy.run(st));
      const oneOff = state.acct['部署'];
      assert.ok(oneOff > 0, '推出產品那一季沒有一次性進帳');
      assert.equal(state.revHist.at(-1), oneOff + lic, '推出產品那一季的全部營收不是一次性進帳加授權收入');
      assert.equal(state.revQ, mean(state.revHist), 'revQ 不是 revHist 的平均');
      assert.ok(state.revQ > state.licQ, '全部營收的平均沒有比授權收入的平均大');
      assert.equal(valuation(state), valuation({ ...state, revQ: 0, lastRevenue: 0, revHist: [] }),
        '估值讀了全部營收（revQ、lastRevenue 或 revHist）');
    } finally {
      U.unseedRng();
    }
  });

  test('VL1 儀表板營收那一欄印全部營收的近四季平均', () => {
    U.seedRng(12);
    try {
      const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
      state.cap = 15;
      for (let i = 1; i <= 3; i++) quarter(state);
      quarter(state, (st) => deploy.run(st));

      /* 儀表板營收那一欄照舊印 revQ：名字寫平均的印它本身，寫近四季的印它乘四 */
      const times = REV_LABEL.includes('平均') ? 1 : 4;
      fixTerm(98, 44);
      U.syncW();
      const rows = header(state).map((row) => U.strip(row));
      assert.ok(rows.some((row) => row.includes(REV_LABEL + ' ' + U.padL(U.usd(state.revQ * times), 7))),
        '儀表板營收那一欄印的不是全部營收的近四季平均：' + rows.find((row) => row.includes('估值')));
    } finally {
      U.unseedRng();
      fixTerm(100, 44);
      U.syncW();
    }
  });
});
