/*
 * 偷情報的四條契約。
 *
 * 這一項從第一季就在選單上，而它動的是全遊戲最貴的那個資源（能力）。
 * 公式只有一行，但那一行同時決定四件事，四件事各自都有一個很近的錯誤版本：
 * 隨機挑一家下手（領先的時候必然抽到比自己弱的）、增益與落後脫鉤、
 * 領先的時候還拿得到東西、以及增益超過落後本身（抄到比被抄的那家還多）。
 *
 * 為什麼只有這裡檢查得到：autoChoice（loop.mjs 的決策樹）從頭到尾沒有提過
 * espionage 這個 id，--sim 按它 0 次。平衡回歸的九百場與 tools/balance.mjs 的十個數字
 * 都量不到這條公式的任何一個係數 —— 改壞了不會有任何一條別的測試變紅。
 *
 * 公式裡有 randFloat(0.4, 2.4)，所以單次抽樣的比較是雜訊：
 * 逐格比大小一律取多次平均，而且先下固定種子。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, fixTerm } from '../helpers.mjs';

fixTerm(100, 44);

await import('../../src/registry.mjs');
const { ACTIONS, espionageGain, espionageTarget } = await import('../../src/actions.mjs');
const U = await import('../../src/core/util.mjs');

const LF = String.fromCharCode(10);
const ESP = ACTIONS.find((a) => a.id === 'espionage');

/* 單次上限，也是落後夠多時的定值。跟 actions.mjs 的那個 18 是同一個數。 */
const MAX = 18;
/* 下限。領先的時候只剩這個。 */
const MIN = 0.2;

/** 對手的能力直接指定，順序照 newRivals()。 */
async function rigged(caps, over = {}) {
  const state = await makeState({ cap: 40, ...over });
  state.rivals.forEach((rival, i) => { rival.cap = caps[i]; });
  state.log = [];
  return state;
}

/** 同一個落後抽 n 次的平均。呼叫端要自己先下種子。 */
function meanGain(gap, n = 600) {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += espionageGain(gap);
  return sum / n;
}

/** 同一個落後抽 n 次，回傳 [最小, 最大]。 */
function spanGain(gap, n = 400) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const got = espionageGain(gap);
    if (got < lo) lo = got;
    if (got > hi) hi = got;
  }
  return [lo, hi];
}

describe('契約一：下手的對象是跑最快的那一家', () => {
  test('挑的是還活著的對手裡能力最高的那一家', async () => {
    const state = await rigged([30, 71, 55, 12]);
    assert.equal(espionageTarget(state).name, state.rivals[1].name);
  });

  test('倒了的那幾家不算 —— 排第二的補上來', async () => {
    const state = await rigged([30, 71, 55, 12]);
    state.rivals[1].alive = false;
    assert.equal(espionageTarget(state).name, state.rivals[2].name);
  });

  test('全倒了就沒有目標', async () => {
    const state = await rigged([30, 71, 55, 12]);
    for (const rival of state.rivals) rival.alive = false;
    assert.equal(espionageTarget(state), null);
  });

  /*
   * 真正會因為那個舊行為失敗的是這一條：pick(alive) 從四家裡隨機抽一家，
   * 每一種係數都改對了也沒有用 —— 四次裡有三次抄的不是前沿。
   * 所以要連跑，而且要看玩家真正讀到的那一句裡寫的是誰。
   */
  test('連跑一百次，結算句寫到的都是同一家', async () => {
    const named = new Set();
    for (let i = 0; i < 100; i++) {
      const state = await rigged([30, 71, 55, 12]);
      ESP.run(state);
      const line = state.log.join(LF);
      for (const rival of state.rivals) if (line.includes(rival.name)) named.add(rival.name);
    }
    assert.equal(named.size, 1, '結算句寫到的有 ' + [...named].join('、'));
    assert.ok(named.has('長明智算'), '寫到的不是能力最高的那一家');
  });
});

describe('契約二：落後越多，拿得越多', () => {
  /*
   * 寫成「不遞減」不是「嚴格遞增」：落後得夠多之後，min() 的第三項（單次上限）
   * 會把相鄰兩格壓成同一個數，而那是對的。
   */
  const GAPS = [0, 1, 2, 4, 7, 10, 14, 18, 22, 26, 30, 34, 40, 55];

  test('每往後落一格，平均增益都不會變少', () => {
    U.seedRng(20260923);
    const means = GAPS.map((gap) => meanGain(gap));
    U.unseedRng();
    const drops = [];
    for (let i = 1; i < GAPS.length; i++) {
      if (means[i] < means[i - 1] - 1e-9) {
        drops.push('落後 ' + GAPS[i - 1] + ' → ' + GAPS[i] + '：'
          + means[i - 1].toFixed(3) + ' → ' + means[i].toFixed(3));
      }
    }
    assert.deepEqual(drops, [], '這幾格的平均增益掉下去了：' + LF + '  ' + drops.join(LF + '  '));
  });

  test('落後兩格以上就真的比得出大小，不是平的', () => {
    U.seedRng(1);
    const near = meanGain(2), far = meanGain(20);
    U.unseedRng();
    assert.ok(far > near * 4, '落後 2 拿 ' + near.toFixed(2) + '，落後 20 拿 ' + far.toFixed(2));
  });

  /*
   * 頂到上限的位置，照 0.58 × 落後 + randFloat(0.4, 2.4) 的下緣算：
   * (18 - 0.4) / 0.58 = 30.3，所以 31 以上不管抽到什麼都是 18。
   * 不是 gap × 0.75 —— 那一項在這裡是 23.25，還遠在上限之上。
   */
  test('落後 31 以上，每一次都正好是單次上限', () => {
    U.seedRng(2);
    const off = [];
    for (const gap of [31, 35, 50, 90]) {
      const [lo, hi] = spanGain(gap);
      if (lo !== MAX || hi !== MAX) off.push('落後 ' + gap + '：' + lo + ' ~ ' + hi);
    }
    U.unseedRng();
    assert.deepEqual(off, [], '這幾格沒有頂在 ' + MAX + '：' + LF + '  ' + off.join(LF + '  '));
  });

  test('落後 30 還沒有頂死 —— 頂到上限的位置照 0.58 那一項算，不是 0.75 那一項', () => {
    U.seedRng(3);
    const [lo, hi] = spanGain(30);
    U.unseedRng();
    assert.ok(lo < MAX, '落後 30 的最小值已經是上限了，0.58 那一項的下緣算錯了');
    assert.ok(lo > 17.5 && hi <= MAX, '落後 30 量到 ' + lo.toFixed(2) + ' ~ ' + hi.toFixed(2));
  });
});

describe('契約三：領先的時候幾乎抄不到東西', () => {
  test('平手或領先一律掉到下限', () => {
    U.seedRng(4);
    const off = [];
    for (const gap of [-40, -12, -3, -0.5, 0]) {
      const [lo, hi] = spanGain(gap);
      if (lo !== MIN || hi !== MIN) off.push('落後 ' + gap + '：' + lo + ' ~ ' + hi);
    }
    U.unseedRng();
    assert.deepEqual(off, [], '前面沒有人可以抄的時候還拿得到東西：' + LF + '  ' + off.join(LF + '  '));
  });

  test('領先的那一季，這一項給的比一次訓練少一個數量級', async () => {
    const state = await rigged([76, 78, 60, 40], { cap: 84 });
    const before = state.cap;
    ESP.run(state);
    assert.ok(state.cap - before <= MIN + 1e-9,
      '領先六點還拿到 ' + (state.cap - before).toFixed(2));
  });
});

describe('契約四：抄不到比對方多的東西', () => {
  test('不管抽到什麼，增益都不超過落後的 0.75', () => {
    U.seedRng(5);
    const over = [];
    for (let gap = 1; gap <= 40; gap += 1) {
      const [, hi] = spanGain(gap, 200);
      if (hi > gap * 0.75 + 1e-9) over.push('落後 ' + gap + '：拿到 ' + hi.toFixed(3));
    }
    U.unseedRng();
    assert.deepEqual(over, [], '這幾格抄回來的比落後的量還多：' + LF + '  ' + over.join(LF + '  '));
  });

  /*
   * 差一點點的時候，增益等於 0.75 那一項 —— 不然隨機項的下緣
   * （0.4）會讓「只落後一點」也拿到快半次訓練的量。
   */
  test('只落後兩點的時候，增益等於 0.75 那一項', () => {
    U.seedRng(6);
    const [lo, hi] = spanGain(2);
    U.unseedRng();
    assert.equal(lo, 1.5);
    assert.equal(hi, 1.5);
  });
});

describe('代價跟著增益一起長', () => {
  /*
   * 落後 50 的時候增益是定值 18，所以這一季的每一筆代價都算得出來，
   * 不必猜。安全債那一條是「你抄回來的東西你自己不懂」——
   * 它必須跟增益連動，固定值會讓落後越多越划算變成沒有代價。
   */
  test('落後 50：能力正好 +18，安全債 +4 + 增益 × 0.9', async () => {
    const state = await rigged([40, 90, 55, 12]);
    const cap0 = state.cap, debt0 = state.debt, gain0 = state.lastCapGain;
    ESP.run(state);
    assert.ok(Math.abs(state.cap - cap0 - MAX) < 1e-9, '能力 +' + (state.cap - cap0));
    assert.ok(Math.abs(state.lastCapGain - gain0 - MAX) < 1e-9, 'lastCapGain 沒有跟著記');
    assert.ok(Math.abs(state.debt - debt0 - (4 + MAX * 0.9)) < 1e-9,
      '安全債 +' + (state.debt - debt0));
  });

  test('沒被抓到也留下爭議決策 —— 這一項沒有乾淨的那一版', async () => {
    let clean = 0;
    for (let i = 0; i < 60; i++) {
      const state = await rigged([40, 90, 55, 12]);
      const sins0 = state.sins;
      ESP.run(state);
      if (state.sins <= sins0) clean++;
    }
    assert.equal(clean, 0, '有 ' + clean + ' 次按完之後帳上什麼都沒有');
  });
});
