import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 對手每季的推進（economy.mjs 的 tickRivals）：長明那一條路，與每一家的風險讀什麼。
 *
 * ── 長明：不退、不解散、每三季放一次 ──
 *
 *   不退       走進事故那一支的那一季，長明的能力與 agg 不因事故變，care 與 debt 照乘
 *   不解散     能力壓在解散門檻底下、解散那一擲中了，長明照樣在場，不推任何解散句
 *   亂數       事故扣能力的那一擲與解散那一擲對長明照樣抽、結果丟掉：一次 tickRivals 之後的下一個亂數
 *              跟長明走普通一家的路時一樣，同一季裡另外三家的每個欄位也一樣
 *   每三季     長明每季的成長先存進 bank，turn % 3 === 2 那一季整筆加進能力、歸零；
 *              debt 照當季的成長累積；普通一家每季直接加
 *
 * 比法：同一個 state 造兩份、同一個種子，其中一份把長明的 key 換成 PLAIN —— 那一份的長明就是普通一家。
 * makeState 的季數是 20（20 % 3 === 2，放的那一季），所以前三條那一季的成長照樣當季進能力。
 *
 * ── 每一家的風險讀什麼 ──
 *
 *   讀 debt    rival.risk 在那一季的成長、對齊與 debt 都加完之後算，事故那一擲之前記下來。
 *              同一家同一季只差 debt 的兩份，debt 多的那一份風險高；每一點 debt 的權重 0.4~1.6
 *              （設計意圖；現值 0.8，玩家那邊是 0.9）。care 從兩條路進風險：推對齊的成長而縮小落差，
 *              與壓 debt 的累積；這裡守的是 debt 那一條。風險再推事故那一擲
 *   頂在 100   debt 再多，風險也不過 100
 *
 * 比法：只留 Heliacal 一家、同一個種子、care 0。成長、對齊與起飛那幾擲都不讀 debt，
 * 兩份抽到的一樣、debt 加的也一樣，所以兩份 debt 的差原封不動走到算風險那一行。
 */

const { GONE_NEWS, tickRivals } = await import('../../src/economy.mjs');
const { RIVAL_GONE3 } = await import('../../src/events/rival-events.mjs');
const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
const { TAKEOFF } = await import('../../src/storylines/takeoff.mjs');

const PLAIN = 'plain';
const CRASH = '發生事故：';

/* 長明風險頂到 100、能力壓在解散門檻底下。only：另外三家不在場；plain：長明的 key 換成 PLAIN。 */
async function crashState({ only = true, plain = false } = {}) {
  const state = await makeState();
  const changming = state.rivals.find((rival) => rival.key === 'changming');
  Object.assign(changming, { cap: 45, align: 0, debt: 100 });
  if (only) for (const rival of state.rivals) rival.alive = rival === changming;
  if (plain) changming.key = PLAIN;
  return { state, changming };
}

/* 跑一季 tickRivals：回傳那一季之後的 state、長明那一家、那一季推的新聞（去色碼）與下一個亂數。 */
async function tick(seed, opts) {
  const { state, changming } = await crashState(opts);
  state.news = [];
  seedRng(seed);
  tickRivals(state);
  const next = rand();
  unseedRng();
  return { state, changming, news: state.news.map(strip), next };
}

/* 長明那一家那一季走進了事故那一支。 */
const crashed = (run) => run.news.some((line) => line.startsWith(run.changming.name + ' ' + CRASH));

/* 第一個讓普通一家（key 換成 PLAIN 的長明）那一季 pred 成立的種子。 */
async function plainSeed(pred, opts = {}) {
  for (let seed = 1; seed <= 2000; seed++) if (pred(await tick(seed, { ...opts, plain: true }))) return seed;
  return assert.fail('兩千個種子都找不到，這條測不出東西');
}

describe('長明不退', () => {
  test('走進事故那一支的那一季：長明的能力與 agg 不因事故變，care 與 debt 照乘；普通一家扣能力、乘 agg', async () => {
    const seed = await plainSeed(crashed);
    const start = (await crashState()).changming;
    const [steady, plain] = [await tick(seed), await tick(seed, { plain: true })];
    assert.ok(crashed(steady), `種子 ${seed}：長明那一季沒有走進事故那一支`);
    const drop = steady.changming.cap - plain.changming.cap;
    assert.ok(drop >= 1 && drop <= 4, `長明比普通一家高 ${drop}，應該正好是事故扣掉的那一擲（1~4）`);
    assert.equal(steady.changming.agg, start.agg, '長明的 agg 被事故衰減了');
    assert.equal(plain.changming.agg, start.agg * 0.95, '普通一家的 agg 沒有乘 0.95');
    assert.equal(steady.changming.care, start.care * 1.1, '長明的 care 沒有照乘');
    assert.equal(steady.changming.care, plain.changming.care);
    assert.equal(steady.changming.debt, plain.changming.debt, '長明的 debt 沒有跟普通一家一樣乘');
  });

  test('能力在解散門檻底下、解散那一擲中了：長明照樣在場，不推任何解散句；普通一家解散', async () => {
    const seed = await plainSeed((run) => !run.changming.alive);
    const steady = await tick(seed);
    assert.ok(steady.changming.cap < 55, `種子 ${seed}：長明的能力 ${steady.changming.cap} 不在解散門檻底下`);
    assert.equal(steady.changming.alive, true, `種子 ${seed}：長明解散了`);
    const gone = [GONE_NEWS, ...Object.values(RIVAL_GONE3)];
    assert.deepEqual(steady.news.filter((line) => gone.some((text) => line.endsWith(text))), [], '長明推了解散句');
    assert.ok(steady.state.rivalLast.changming.text.startsWith(CRASH), '長明最近一則應該是那一季的事故句');
  });

  test('亂數消耗：一次 tickRivals 之後的下一個亂數跟長明走普通一家的路時一樣，另外三家每個欄位也一樣', async () => {
    const seed = await plainSeed(crashed, { only: false });
    const [steady, plain] = [await tick(seed, { only: false }), await tick(seed, { only: false, plain: true })];
    assert.ok(crashed(steady), `種子 ${seed}：長明那一季沒有走進事故那一支`);
    assert.equal(steady.next, plain.next, '長明走事故那一支多抽或少抽了亂數');
    const others = (run) => run.state.rivals.filter((rival) => rival !== run.changming);
    assert.deepEqual(others(steady), others(plain), '另外三家同一季的欄位跟著變了');
  });
});

/*
 * 只留長明、能力壓低（不起飛、風險低），從第 0 季連跑 turns 季，每季的種子是 seed 加季數。
 * plainAt 那一季開跑之前把長明的 key 換成 PLAIN。回傳開局與每季跑完之後長明的能力、bank、debt 與那一季推的新聞。
 */
async function seasons(seed, turns, plainAt = -1) {
  const state = await makeState({ turn: 0 });
  const changming = state.rivals.find((rival) => rival.key === 'changming');
  Object.assign(changming, { cap: 20, align: 40, debt: 20 });
  for (const rival of state.rivals) rival.alive = rival === changming;
  const snap = () => ({ cap: changming.cap, bank: changming.bank, debt: changming.debt });
  const start = snap();
  const after = [];
  for (; state.turn < turns; state.turn++) {
    if (state.turn === plainAt) changming.key = PLAIN;
    state.news = [];
    seedRng(seed + state.turn);
    tickRivals(state);
    unseedRng();
    after.push({ ...snap(), news: state.news.map(strip) });
  }
  return { start, after };
}

/* 浮點加減的順序不同，差在最後幾個位元。 */
const near = (got, want, msg) => assert.ok(Math.abs(got - want) < 1e-9, `${msg}：${got} 與 ${want}`);

describe('長明每三季放一次', () => {
  test('連跑六季：成長存進 bank、能力不動，第 2、5 季放出那三季的總和、bank 歸零；debt 照當季的成長；普通一家每季直接加', async () => {
    const seed = 1;
    const { start, after: steady } = await seasons(seed, 6);
    assert.equal(start.bank, 0, '長明開局的 bank 不是 0');
    let banked = 0;
    for (let turn = 0; turn < 6; turn++) {
      const pre = turn ? steady[turn - 1] : start;
      const plain = (await seasons(seed, turn + 1, turn)).after[turn];
      for (const run of [steady[turn], plain]) {
        assert.ok(!run.news.some((line) => line.includes(CRASH)), `第 ${turn} 季走進了事故那一支，這條測不出東西`);
        assert.ok(run.cap < TAKEOFF, `第 ${turn} 季起飛了，這條測不出東西`);
      }
      const growth = plain.cap - pre.cap;
      assert.ok(growth > 0, `第 ${turn} 季普通一家的能力沒有直接加`);
      assert.equal(plain.bank, pre.bank, `第 ${turn} 季普通一家動了 bank`);
      assert.equal(steady[turn].debt, plain.debt, `第 ${turn} 季長明的 debt 不是照當季的成長累積`);
      banked += growth;
      if (turn % 3 === 2) {
        assert.equal(steady[turn].bank, 0, `第 ${turn} 季放完 bank 沒有歸零`);
        near(steady[turn].cap - pre.cap, banked, `第 ${turn} 季放出來的量不等於這三季存進的總和`);
        banked = 0;
      } else {
        assert.equal(steady[turn].cap, pre.cap, `第 ${turn} 季長明的能力因成長變了`);
        near(steady[turn].bank - pre.bank, growth, `第 ${turn} 季存進 bank 的不是當季的成長`);
      }
    }
  });
});

/*
 * 只留 Heliacal 一家（能力 30、對齊 26，不起飛），debt 照給，跑一季 tickRivals，回傳那一家。
 * care 0：那一季的 debt 只加不減，給得再少也不會在算風險之前被壓到 0。
 */
async function riskAt(seed, debt) {
  const state = await makeState();
  const helion = state.rivals.find((rival) => rival.key === 'helion');
  Object.assign(helion, { cap: 30, align: 26, care: 0, debt });
  for (const rival of state.rivals) rival.alive = rival === helion;
  seedRng(seed);
  try { tickRivals(state); } finally { unseedRng(); }
  return helion;
}

describe('對手的風險讀它自己的安全債', () => {
  test('同一家同一季只差 debt：多的那一份風險高，每一點 debt 0.4~1.6（設計意圖：debt 是 care 進風險的兩條路之一；現值 0.8）', async () => {
    for (let seed = 1; seed <= 8; seed++) {
      const [low, high] = [await riskAt(seed, 4), await riskAt(seed, 8)];
      assert.equal(high.cap, low.cap, `種子 ${seed}：兩份的能力不一樣，比的不只是 debt`);
      assert.equal(high.align, low.align, `種子 ${seed}：兩份的對齊不一樣，比的不只是 debt`);
      assert.ok(high.risk < 100, `種子 ${seed}：debt 8 的風險就頂到 100，量不出每一點的權重`);
      const per = (high.risk - low.risk) / 4;
      assert.ok(per >= 0.4 && per <= 1.6, `種子 ${seed}：每一點 debt 讓風險動了 ${per}`);
    }
  });

  test('風險頂在 100', async () => {
    assert.equal((await riskAt(1, 500)).risk, 100);
  });
});
