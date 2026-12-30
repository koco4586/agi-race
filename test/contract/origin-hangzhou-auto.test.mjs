import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 開源那一家（key hangzhou）在無人值守下的兩件事：
 *
 *   星際之門    兩期對這一格都不觸發：門檻、錢都給足，stargateOffer 與 stargatePhase2 前後 state 一個字都不動、
 *               亂數一顆都不抽（SG_ROUTE 那一道閘在任何 select 與 randInt 之前）；SG_ROUTE 查不到的開局同一個狀態會走進提案（台北走自己的兩期，由 taipei-line.test.mjs 的 T2 守）
 *   開源提案    上一代領先不超過 OS_GATED_OPEN 的門檻時只有完整開源按得到：每演一次 osOpen +25、osCount +1、
 *               osPicks 多一筆 full；超過時選的是完整開源或學術機構（學術機構 osOpen +12），門檻兩邊都要演到；
 *               車庫那一格同一顆種子、同樣的次數裡選過別項（探針分得出兩種開局）
 *
 * 要無人值守替它按選項，所以 enableAuto() 要在任何模組載入之前。畫面那一側在 origin-hangzhou.test.mjs。
 */
enableAuto();

await import('../../src/registry.mjs');
const { SG_ROUTE, stargateOffer, stargatePhase2 } = await import('../../src/storylines/stargate.mjs');
const { OS_GATED_OPEN, openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { COMPANIES } = await import('../../src/state.mjs');
const { rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');

const HZ = 'hangzhou';
/* 另外三格 */
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== HZ);
/* 兩期的門檻（季數、能力、公司地位）與錢都遠過線的一局；phase2 另外給第一期簽過 */
const ripe = (origin, over = {}) => makeState({ origin, turn: 30, cap: 60, stage: 5, money: 1e9, ...over });

describe('星際之門', () => {
  test('N2 這一格：兩期都不觸發 —— state 一個字都不動、下一個亂數跟沒叫一樣', async () => {
    for (const [name, fn, over] of [['stargateOffer', stargateOffer, {}], ['stargatePhase2', stargatePhase2, { stargate: true }]]) {
      const state = await ripe(HZ, over);
      const before = JSON.stringify(state);
      seedRng(31);
      const plain = rand();
      seedRng(31);
      await fn(state);
      const next = rand();
      unseedRng();
      assert.equal(JSON.stringify(state), before, name + ' 動到了 state');
      assert.equal(next, plain, name + ' 抽了亂數');
    }
  });

  test('N2 另外三格同一個狀態：第一期會問（簽或拒絕），第二期會演', async () => {
    seedRng(31);
    try {
      /* 走通用那一條的開局（SG_ROUTE 查不到的）；台北走自己的兩期，通用兩期不觸發由 taipei-line.test.mjs 的 T2 守 */
      for (const key of OTHERS.filter((key) => SG_ROUTE[key] === undefined)) {
        const offered = await ripe(key);
        await stargateOffer(offered);
        assert.ok(offered.stargate || offered.stargateDeclined, key + ' 沒有收到第一期的提案');
        const second = await ripe(key, { stargate: true });
        await stargatePhase2(second);
        assert.equal(second.stargate2, true, key + ' 沒有演第二期');
      }
    } finally {
      unseedRng();
    }
  });
});

describe('開源提案', () => {
  /*
   * 同一個 state 一直叫到演滿 plays 次（每次演完把次數繞回第 1~3 次），回傳每一次的 { lead, got }：
   * lead 是演之前那一頁的上一代領先幾點，got 是選的那一項與點數、次數的差
   */
  async function play(origin, plays) {
    const state = await makeState({ origin, cap: 50, money: 5e9, turn: 20 });
    const runs = [];
    seedRng(19);
    try {
      for (let i = 0; i < 2000 && runs.length < plays; i++) {
        state.osCd = 0;
        state.osCount = runs.length % 3;
        const before = { open: state.osOpen, count: state.osCount, picks: state.osPicks.length };
        const lead = openSourcePage(state, 1).gen.lead;
        await openSourceEvent(state);
        if (state.osCount === before.count) continue;
        runs.push({ lead, got: { pick: state.osPicks[state.osPicks.length - 1], open: state.osOpen - before.open,
          count: state.osCount - before.count, picks: state.osPicks.length - before.picks } });
      }
    } finally {
      unseedRng();
    }
    assert.equal(runs.length, plays, origin + ' 兩千次叫不滿 ' + plays + ' 次，探針壞了');
    return runs;
  }

  test('N3 這一格領先不超過門檻時每一次都選完整開源：osOpen +25、osCount +1、osPicks 多一筆 full；' +
       '超過時完整開源或學術機構（osOpen +12）；門檻兩邊都演到；車庫那一格選過別項', async () => {
    const limit = OS_GATED_OPEN[HZ];
    const runs = await play(HZ, 24);
    for (const { lead, got } of runs) {
      if (lead <= limit) assert.deepEqual(got, { pick: 'full', open: 25, count: 1, picks: 1 });
      else assert.deepEqual(got, got.pick === 'gated' ? { pick: 'gated', open: 12, count: 1, picks: 1 }
        : { pick: 'full', open: 25, count: 1, picks: 1 }, '領先 ' + lead + ' 選了 ' + got.pick);
    }
    assert.ok(runs.some((run) => run.lead <= limit) && runs.some((run) => run.lead > limit), '二十四次沒有演到門檻兩邊，探針壞了');
    const garage = await play('garage', 24);
    assert.ok(garage.some((run) => run.got.pick !== 'full'), '車庫那一格二十四次都選完整開源，探針分不出兩種開局');
  });
});
