/*
 * 每季結算送出去的兩個訊號：儀表板上的「年化營收」，以及起飛前的那一句警告。
 * 兩個都是一整場遊戲跑出來的序列，不是任何一個函式的回傳值，所以放在回歸層。
 *
 * 量法：把 state.revQ 與 state.news 換成會記帳的存取器再跑完一場。
 * state.news 每季被 loop.mjs 重新指派成 []，所以在 setter 裡結算上一季就讀得到全部。
 * 兩個存取器都只讀不寫，不改變任何機制，也不動亂數串流
 * （120 顆固定種子的結局／季數／能力／資金，改前改後逐場一致）。
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto } from '../helpers.mjs';

enableAuto();                       // 必須早於任何 src 的 import

const TAKEOFF_WARN = '接近迴圈閉合';
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
/* $1M 以下的季度不算跳動 —— 0 → 0 算不出比率，而且那時候畫面上就是 $0M */
const FLOOR = 1;

async function playWatched(seed) {
  await import('../../src/registry.mjs');       // 少了它跑的是內容殘缺的版本
  const { gameLoop } = await import('../../src/loop.mjs');
  const { COMPANIES, DIFFS, newGame } = await import('../../src/state.mjs');
  const { seedRng, pick } = await import('../../src/core/util.mjs');
  seedRng(seed);
  const state = newGame(pick(COMPANIES), DIFFS.normal);
  state.acct = {};
  state.acctBase = state.money;

  const revQ = [];
  let v = state.revQ;
  Object.defineProperty(state, 'revQ', {
    configurable: true, get: () => v, set: (x) => { v = x; revQ.push(x); },
  });

  let warns = 0;
  let news = state.news;
  const tally = () => { warns += news.filter((l) => String(l).indexOf(TAKEOFF_WARN) >= 0).length; };
  Object.defineProperty(state, 'news', {
    configurable: true, get: () => news, set: (x) => { tally(); news = x; },
  });

  const [ending] = await gameLoop(state);
  tally();
  return { seed, ending, s: state, revQ, warns };
}

let games;
before(async () => {
  games = [];
  for (const seed of SEEDS) games.push(await playWatched(seed));
}, { timeout: 120000 });

/** 相鄰兩季的變化率，兩端都要高於 FLOOR 才算。 */
const deltas = (ser) => {
  const out = [];
  for (let i = 1; i < ser.length; i++) {
    const a = ser[i - 1], b = ser[i];
    out.push(a > FLOOR && b > FLOOR ? b / a - 1 : null);
  }
  return out;
};

describe('年化營收是年化的', () => {
  /*
   * 「年化營收」不能是單季乘四：那樣年化的其實只有一季。
   * 部署收入是被動營收的 4.5 倍，所以部署季與非部署季固定差 5.5 倍：
   * 實測種子 7 的 Q31 是 $2.55T（+523%）、Q32 是 $513B（−80%）。
   * 估值的第一項就是這個數字乘四，所以估值跟著甩。
   */
  test('沒有任何一季腰斬到剩三成以下', () => {
    const bad = [];
    for (const g of games) {
      deltas(g.revQ).forEach((d, i) => {
        if (d !== null && d < -0.70) {
          bad.push(`seed ${g.seed} Q${i + 1}：${g.revQ[i].toFixed(0)} → ${g.revQ[i + 1].toFixed(0)}（${(d * 100).toFixed(0)}%）`);
        }
      });
    }
    assert.deepEqual(bad, [], bad.slice(0, 6).join('\n  '));
  });

  test('沒有鋸齒：漲超過一倍之後，下一季又跌掉一半', () => {
    const saw = [];
    for (const g of games) {
      const d = deltas(g.revQ);
      for (let i = 0; i + 1 < d.length; i++) {
        if (d[i] !== null && d[i + 1] !== null && d[i] > 1.0 && d[i + 1] < -0.5) {
          saw.push(`seed ${g.seed} Q${i + 1}：+${(d[i] * 100).toFixed(0)}% 接著 ${(d[i + 1] * 100).toFixed(0)}%`);
        }
      }
    }
    assert.deepEqual(saw, [], saw.slice(0, 6).join('\n  '));
  });

  /*
   * 這一條檢查的是「滾動平均沒有把真正的成長一起抹掉」，所以它只量
   * **跑完整場**的那些場次。中途被董事會開除或破產的一局，營收本來就沒有
   * 走完它的曲線 —— 拿它來量平滑，量到的是那一局的運氣，不是平滑的參數。
   * 底下那一行檢查它有沒有變成空的：十二顆種子至少要有十顆跑得夠長。
   */
  const LONG = 30;

  test('但成長沒有被壓掉 —— 跑得完的場次還是漲了好幾個數量級', () => {
    const full = games.filter((g) => g.revQ.length >= LONG);
    assert.ok(full.length >= 10,
      `十二顆種子只有 ${full.length} 顆跑超過 ${LONG} 季，這條測試已經沒有樣本了`);
    for (const g of full) {
      const last = g.revQ.at(-1), first = g.revQ.find((x) => x > FLOOR);
      assert.ok(last > first * 50,
        `seed ${g.seed} 的年化營收從 ${first.toFixed(0)} 只走到 ${last.toFixed(0)}`);
    }
  });
});

describe('年化營收的第一季', () => {
  /*
   * 滾動平均的分母用「已經過的季數」，不是固定 4。
   * 固定 4 的話開局三季會被無中生有地打成四分之一 ——
   * 那不是平滑，是偏誤，而且玩家看到的第一個數字就是錯的。
   */
  test('開局第一季就等於那一季真正入帳的營收', async () => {
    const { tickEconomy } = await import('../../src/economy.mjs');
    const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
    const { seedRng } = await import('../../src/core/util.mjs');
    seedRng(99);
    const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    state.stage = 2; state.turn = 1;
    const before = state.money;
    tickEconomy(state);
    const revenue = state.lastRevenue;
    assert.ok(revenue > 0, '這個狀態應該要有被動營收才測得到東西');
    assert.ok(Math.abs(state.revQ - revenue) < 1e-9,
      `第一季的年化營收是 ${state.revQ.toFixed(2)}，實際入帳是 ${revenue.toFixed(2)}`);
    assert.ok(before !== state.money);
  });
});

describe('起飛警告只印一次', () => {
  /*
   * 「接近迴圈閉合的那一格」要有一次性旗標：少了它，cap 落在 60~70 的每一季
   * 都會再印一次，實測平均 4.9 次／場、最多 14 次。
   * 這是全遊戲最該被聽見的一句警告之一，連念五季就變成背景雜訊。
   */
  test('一場最多一次', () => {
    const loud = games.filter((g) => g.warns > 1)
      .map((g) => `seed ${g.seed} 印了 ${g.warns} 次`);
    assert.deepEqual(loud, [], loud.join('、'));
  });

  test('但沒有整句消失 —— 走到那個窗口的場次還是聽得到', () => {
    const heard = games.filter((g) => g.warns === 1).length;
    assert.ok(heard >= 8, `12 場裡只有 ${heard} 場聽到那句警告`);
  });
});

/*
 * 能力里程碑與公司地位那兩頁排在季度結算頁**之前**（loop.mjs）——
 * 它們是這一季的頭條，不是附註。排在後面的時候，玩家先讀完一頁收支，
 * 才被告知剛才那一季其實發生了一件大事。
 *
 * 代價是 checkMilestones 拿 state.log 當暫存區：清空 → 跑 fx → 把 fx 寫的
 * 那幾行收成 fxLines。收完沒有還回去的話，玩家這一季按的那個行動印過的每一句話
 * 都會在結算頁上消失，而且畫面上不會有任何徵兆 —— 那一頁只是變短。
 */
describe('里程碑不會清掉這一季的行動輸出', () => {
  test('跑完之後 state.log 還在', async () => {
    const { makeState } = await import('../helpers.mjs');
    await import('../../src/registry.mjs');
    const { checkMilestones, MILESTONES } = await import('../../src/milestones.mjs');
    const state = await makeState({ cap: MILESTONES[0].at + 1, align: 30, debt: 5, risk: 10 });
    state.milestones = {};
    const mine = ['▸ 訓練完成：能力 +2.3', '  評估團隊說：它在某些題目上的表現，我們解釋不了。'];
    state.log = [...mine];
    await checkMilestones(state);
    assert.ok(Object.keys(state.milestones).length > 0,
      '探針一個里程碑都沒有觸發，這條測試是空的');
    for (const l of mine) {
      assert.ok(state.log.includes(l),
        '行動寫進 state.log 的這一行被里程碑清掉了，結算頁上它就消失了：' + l);
    }
  });
});
