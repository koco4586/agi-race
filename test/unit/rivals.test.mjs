import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 四家對手的關係軌（rivals.mjs）：分數怎麼算（relScore 與它的常數表、全面揭露過的扣分）、等級讀哪裡、
 * 走到第三級的家數（alliedTag）；長明的分數是這一刻的領先、跟著兩邊的能力當下就變；開源提案寫 osOpen。
 * 驅動器 rivalEvent 寫的 rel / relCd / relTrades / valTier 由 rival-driver.test.mjs 守。另外守
 * state.mjs 的 newRivals 給四家的起始 agg / care（agg 乘難度係數、care 不乘）。
 *
 * 開源提案那一條要無人值守模式替它按選項，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { CAPN, HOSTILE_PTS, MED, PT, THRESH, VAL_AT, VAL_PTS, alliedTag, pts, relLevel, relScore,
  rivalEvent } = await import('../../src/rivals.mjs');
const { tickRivals } = await import('../../src/economy.mjs');
const { openSourceEvent } = await import('../../src/storylines/opensource.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame, newRivals } = await import('../../src/state.mjs');
const { seedRng, strip, unseedRng, usd } = await import('../../src/core/util.mjs');

const KEYS = ['aurelian', 'changming', 'covenant', 'helion'];

describe('標記換成點數：每一種在中位的一場裡值 30 點上下', () => {
  test('PT 是 30 ÷ MED 四捨五入，CAPN 是 MED 的兩倍，三張表是同一組鍵', () => {
    assert.deepEqual(Object.keys(PT).sort(), Object.keys(MED).sort());
    assert.deepEqual(Object.keys(CAPN).sort(), Object.keys(MED).sort());
    for (const k of Object.keys(MED)) {
      assert.equal(PT[k], Math.round(30 / MED[k]), `${k}：每次 ${PT[k]} 點，中位 ${MED[k]} 次`);
      assert.equal(CAPN[k], MED[k] * 2, `${k}：上限 ${CAPN[k]} 不是中位 ${MED[k]} 的兩倍`);
    }
  });

  test('次數先夾在 CAPN 再乘：spend 標記 5 次只算 2 次', async () => {
    assert.equal(pts(await makeState({ marks: { spend: 5 } }), 'spend'), 60);
    assert.equal(pts(await makeState({ marks: { spend: 1 } }), 'spend'), 30);
    assert.equal(pts(await makeState({ marks: {} }), 'spend'), 0);
  });
});

describe('relScore：四家各讀各的', () => {
  test('四家的 key 在 newRivals、newGame 的 rel、THRESH 三處一致', () => {
    const fresh = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    assert.deepEqual(newRivals(1).map((r) => r.key).sort(), KEYS);
    assert.deepEqual(Object.keys(fresh.rel).sort(), KEYS);
    assert.deepEqual(Object.keys(THRESH).sort(), KEYS);
    assert.equal(Object.getPrototypeOf(THRESH), null, 'THRESH 拿 key 查表，要沒有原型');
  });

  test('開局 Signatory 分數是 −30（對齊研究還沒按過）、另外三家 0；等級都是 0，沒有一家走到第三級', () => {
    const fresh = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    for (const k of KEYS) {
      assert.equal(relScore(fresh, k), k === 'covenant' ? 0 - 30 : 0, `${k} 開局分數不對`);
      assert.equal(relLevel(fresh, k), 0, `${k} 開局等級不是 0`);
      assert.deepEqual(fresh.relAt[k], {}, k + ' 開局就有升級紀錄');
    }
    assert.equal(alliedTag(fresh), '');
  });

  test('Heliacal：蓋起來 + 留到以後 + 拿人去換 − 找監管 − 攤開來講', async () => {
    const state = await makeState({ marks: { cover: 3, defer: 1, spend: 1, invite: 1, open: 2 } });
    assert.equal(relScore(state, 'helion'), 12 + 15 + 30 - 6 - 4);
  });

  test('Heliacal 的兩條路取高的、不相加', async () => {
    const lowMarks = await makeState({ marks: { cover: 3, open: 1 }, valTier: 2 });
    assert.equal(relScore(lowMarks, 'helion'), 60, '標記分 10、估值第二階 60，應該是 60');
    const highMarks = await makeState({ marks: { cover: 5, defer: 2, spend: 1 }, valTier: 1 });
    assert.equal(relScore(highMarks, 'helion'), 80, '標記分 80、估值第一階 40，應該是 80 而不是 120');
  });

  test('估值三階各對 Heliacal 的一級：VAL_PTS 第 n 階剛好是第 n 級的門檻', () => {
    assert.deepEqual(VAL_PTS, [0, ...THRESH.helion]);
  });

  test('VAL_AT 跟 valuation() 同一個單位（百萬美元）：印出來是 $2T / $20T / $80T', () => {
    assert.deepEqual(VAL_AT.map(usd), ['$2.00T', '$20T', '$80T']);
    assert.equal(VAL_PTS.length, VAL_AT.length + 1);
  });

  test('Signatory：攤開來講 + 找監管 + 回頭去補 − 蓋起來 − 拿人去換（open 夾在 32 次）', async () => {
    /* 對齊研究按過 5 次，那一項是 0 */
    const state = await makeState({ marks: { open: 40, invite: 2, mend: 3, cover: 2, spend: 1 }, acts: { align: 5 } });
    assert.equal(relScore(state, 'covenant'), 64 + 12 + 12 - 8 - 30);
  });

  test('Antecessor：開源累計 + 每份公開的事故報告 15 點；長明：這一刻的領先，落後是負的', async () => {
    const state = await makeState({ osOpen: 37, openReports: 2 });
    assert.equal(relScore(state, 'aurelian'), 37 + 30, 'Antecessor 開源 37、公開兩份：應該是 67');
    const changming = state.rivals.find((r) => r.key === 'changming');
    changming.cap = state.cap - 42;
    assert.equal(relScore(state, 'changming'), 42, '領先長明 42，分數應該是 42');
    changming.cap = state.cap + 12;
    assert.equal(relScore(state, 'changming'), -12, '落後長明 12，分數照實是 -12');
  });
});

describe('全面揭露過的對手扣好感', () => {
  test('帶 hostile 的那一家少 HOSTILE_PTS（10），Heliacal 是兩條路取高之後再扣；別家不變，state.rel 不動', async () => {
    const state = await makeState({ marks: { cover: 3, open: 1, invite: 2 }, valTier: 2, osOpen: 37 });
    state.rel.helion = 2;
    const before = Object.fromEntries(KEYS.map((k) => [k, relScore(state, k)]));
    state.rivals.find((r) => r.key === 'helion').hostile = true;
    assert.equal(HOSTILE_PTS, 10, '全面揭露的扣分應該是 10');
    assert.deepEqual(Object.fromEntries(KEYS.map((k) => [k, relScore(state, k)])),
      { ...before, helion: 60 - HOSTILE_PTS }, '標記分 -2、估值第二階 60：取 60 再扣');
    await rivalEvent(state, { events: [], visits: [] });
    assert.deepEqual(state.rel, { helion: 2, changming: 0, aurelian: 0, covenant: 0 }, '扣了好感，等級不該動');
  });

  test('全面揭露標的是所有還活著的對手：四家都帶 hostile，每一家各少 HOSTILE_PTS', async () => {
    const state = await makeState({ marks: { cover: 3, open: 1, invite: 2 }, valTier: 2, osOpen: 37 });
    const before = Object.fromEntries(KEYS.map((key) => [key, relScore(state, key)]));
    for (const rival of state.rivals) if (rival.alive) rival.hostile = true;
    assert.equal(state.rivals.filter((rival) => rival.hostile).length, 4, '前提：四家都還活著');
    assert.deepEqual(Object.fromEntries(KEYS.map((key) => [key, relScore(state, key)])),
      Object.fromEntries(KEYS.map((key) => [key, before[key] - HOSTILE_PTS])), '四家都帶 hostile：每一家應該各少 HOSTILE_PTS');
  });
});

describe('等級與第三級', () => {
  test('relLevel 讀 state.rel，不從分數重算', async () => {
    const state = await makeState({ marks: { open: 32, invite: 10, mend: 16 } });
    state.rel.helion = 2;
    assert.equal(relLevel(state, 'helion'), 2, '分數 0 的時候等級也不退');
    assert.ok(relScore(state, 'covenant') > THRESH.covenant[2]);
    assert.equal(relLevel(state, 'covenant'), 0, '分數夠了，等級仍然只看 state.rel');
  });

  test('一家走到第三級，另外三家照樣走得到第三級；那一家解散了照樣算已結盟', async () => {
    const state = await makeState({ marks: { open: 32, mend: 16 }, acts: { align: 5 } });
    state.rel.aurelian = 3;
    state.rel.covenant = 2;
    assert.equal(alliedTag(state), ' · 已結盟');
    const cov3 = { id: 'cov3', co: 'covenant', lvl: 3, accept: 0, kicker: '測試', t: 'cov3', b: ['一行。'],
      opts: [{ label: '好', hint: '', fx: () => '' }] };
    await rivalEvent(state, { events: [cov3], visits: [] });
    assert.deepEqual(state.rel, { helion: 0, changming: 0, aurelian: 3, covenant: 3 });
    state.rivals.find((r) => r.key === 'aurelian').alive = false;
    assert.equal(alliedTag(state), ' · 已結盟 ×2');
    assert.deepEqual(state.rel, { helion: 0, changming: 0, aurelian: 3, covenant: 3 });
  });
});

describe('長明的分數跟著領先走、開源提案寫 osOpen', () => {
  test('tickRivals 推了長明的能力、你的能力變了，長明的分數當下就跟著變：落後是負的，領先掉下去跟著掉', async () => {
    seedRng(7);
    const state = await makeState({ cap: 1 });
    const cm = state.rivals.find((r) => r.key === 'changming');
    const score = () => relScore(state, 'changming');
    tickRivals(state);
    assert.ok(cm.cap > state.cap, '前提：能力 1 的局，tickRivals 之後長明領先你');
    assert.equal(score(), state.cap - cm.cap, '落後長明的時候分數是負的差');
    assert.ok(score() < 0, '落後長明，分數應該是負的：' + score());
    state.cap = 80;
    cm.cap = 10;
    tickRivals(state);
    assert.equal(score(), 80 - cm.cap, '能力 80、tickRivals 之後的長明：分數應該是兩邊的差');
    assert.ok(score() > 0, '領先長明，分數應該是正的：' + score());
    state.cap = 0;
    assert.equal(score(), 0 - cm.cap, '你的能力掉到 0，不等下一次 tickRivals，分數當下就跟著掉');
    assert.ok(score() < 0, '落後長明，分數應該是負的：' + score());
    unseedRng();
  });

  test('開源提案的四個選項各給 osOpen 固定的點數', async () => {
    const WANT = {
      '完整開源權重': 25, '開放給通過審查的學術機構': 12, '只發表論文與模型卡': 0, '拒絕，並說明理由': -15,
    };
    const got = {};
    seedRng(11);
    const state = await makeState({ cap: 50, money: 5e9, turn: 20 });
    for (let i = 0; i < 400 && Object.keys(got).length < 4; i++) {
      state.osCd = 0;
      state.osCount = 0;
      state.osPicks = [];
      state.log = [];
      const before = { n: state.osCount, pts: state.osOpen };
      await openSourceEvent(state);
      if (state.osCount === before.n) continue;
      const line = state.log.map(strip).find((l) => l.includes('開源提案：'));
      got[line.split('開源提案：')[1]] = state.osOpen - before.pts;
    }
    unseedRng();
    assert.deepEqual(got, WANT);
  });
});

describe('newRivals：四家的起始 agg / care', () => {
  /* 起始值 [agg, care]：agg 乘難度係數，care 不乘 */
  const START = { helion: [1.25, 0.42], changming: [1.05, 0.72], aurelian: [0.80, 1.15], covenant: [0.85, 1.50] };

  test('四家的起始 agg、care 照 START 那張表；四個難度都是 agg 乘係數、care 不乘', () => {
    const covenant = newRivals(1).find((rival) => rival.key === 'covenant');
    assert.equal(covenant.agg, 0.85);
    assert.equal(covenant.care, 1.5);
    for (const [dk, diff] of Object.entries(DIFFS)) {
      for (const rival of newRivals(diff.agg)) {
        const [agg, care] = START[rival.key];
        assert.equal(rival.agg, agg * diff.agg, `${dk}：${rival.key} 的 agg 不是 ${agg} 乘 ${diff.agg}`);
        assert.equal(rival.care, care, `${dk}：${rival.key} 的 care 不是 ${care}`);
      }
    }
  });
});
