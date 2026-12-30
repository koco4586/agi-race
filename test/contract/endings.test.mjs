import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 結局判定 checkEnd（endings.mjs）的形狀。守的是階梯、順序與季數，不是門檻的數字。
 *
 *   抵達 AGI 之後的四階  就緒度由高到低依序是 ALIGNED → NARROW → UNEASY → DOOM_SELF。
 *                        同一個安全債，就緒度越低階越低；同一個就緒度，安全債越高階越低；
 *                        安全債的門檻一階比一階鬆，就緒度滿分時四階照順序都走得到
 *   優先序              一起抵達 → 自己抵達 → 曙光抵達 → 對手失控 → 對手抵達 → 董事會 → 破產
 *                        → 全球暫停 → 時間到 → 沒有結局。造一個每一條都成立的狀態，從最前面一條
 *                        一條拿掉，回傳照這個順序換
 *   對手抵達            對齊高、落差小、風險低三件都成立是 RIVAL_SAFE，少一件是 RIVAL_DOOM；解散的對手不算。
 *                        風險照判的那一刻的能力、對齊與安全債現算，不讀 tickRivals 記下的那一欄：兩者相反的兩局照現算的判
 *   全球暫停            監管高、領先者離 AGI 還遠，要連續好幾季才成立；監管掉下來一季就重新數。
 *                        季數在這裡量出來再用
 *   破產                錢低於「一次訓練費的負值」的那一季記一筆，連兩季才是結局；剛好在線上不算；
 *                        中間補上一季計數歸零。線是 −trainCost(state)，跟著幣值走；季末那一句
 *                        「下一季再補不上」跟結局用同一條線
 *
 * checkEnd 呼叫一次算一季：破產（brokeQ）與全球暫停（freezeCount）的計數器在判定函式裡累加。
 * 遊戲迴圈一季呼叫它一次（loop.mjs 的 gameLoop）；這裡要數季的地方也是一次呼叫一季。
 * 要加第二個呼叫者，先把兩個計數搬出去，否則一季會數兩次。
 */
enableAuto();

await import('../../src/registry.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
const { AGI } = await import('../../src/core/tables.mjs');
const { readiness, trainCost } = await import('../../src/derive.mjs');
const { rivalRiskOf, tickEconomy } = await import('../../src/economy.mjs');
const { seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');

/* 抵達之後的四階，由好到壞 */
const TIERS = ['ALIGNED', 'NARROW', 'UNEASY', 'DOOM_SELF'];
const rankOf = (end, what) => {
  const at = end ? TIERS.indexOf(end[0]) : -1;
  assert.ok(at >= 0, `${what}：抵達 AGI 之後回的不是四階之一，是 ${JSON.stringify(end)}`);
  return at;
};
/* 一串名次裡相鄰重複的拿掉：[0,0,1,1,3] → [0,1,3] */
const steps = (ranks) => ranks.filter((rank, at) => at === 0 || rank !== ranks[at - 1]);

/** 自己剛好抵達 AGI 的狀態；就緒度是 pct / 100，其餘的結局條件都不成立 */
const arrived = (pct, debt) => makeState({ cap: AGI, align: AGI * pct / 100, debt });

/** 同一個狀態改就緒度與安全債再問一次（抵達那一段在任何計數器之前就回傳，重用不會累加） */
function askAt(state, pct, debt) {
  state.align = AGI * pct / 100;
  state.debt = debt;
  return rankOf(checkEnd(state), `就緒度 ${pct}%、安全債 ${debt}`);
}

describe('抵達 AGI 之後的四階：就緒度與安全債', () => {
  test('安全債很低時，就緒度 0.95 / 0.75 / 0.6 / 0.4 依序是 ALIGNED、NARROW、UNEASY、DOOM_SELF', async () => {
    const got = [];
    for (const pct of [95, 75, 60, 40]) {
      const state = await arrived(pct, 0);
      assert.ok(Math.abs(readiness(state) - pct / 100) < 1e-9, `造出來的就緒度是 ${readiness(state)}，不是 ${pct / 100}`);
      got.push(checkEnd(state)[0]);
    }
    assert.deepEqual(got, TIERS);
  });

  test('同一個安全債，就緒度越低階越低；安全債很低時四階照順序都走得到', async () => {
    const state = await arrived(100, 0);
    for (const debt of [0, 20, 40, 60, 80]) {
      const ranks = [];
      for (let pct = 100; pct >= 0; pct--) ranks.push(askAt(state, pct, debt));
      for (let at = 1; at < ranks.length; at++) {
        assert.ok(ranks[at] >= ranks[at - 1],
          `安全債 ${debt}：就緒度從 ${101 - at}% 降到 ${100 - at}%，結局從 ${TIERS[ranks[at - 1]]} 升成 ${TIERS[ranks[at]]}`);
      }
      if (debt === 0) assert.deepEqual(steps(ranks), [0, 1, 2, 3], '安全債 0 時就緒度由高到低沒有走過完整的四階');
    }
  });

  test('同一個就緒度，安全債越高階越低；就緒度滿分時四階照順序都走得到', async () => {
    const state = await arrived(100, 0);
    for (const pct of [100, 95, 75, 60, 40]) {
      const ranks = [];
      for (let debt = 0; debt <= 100; debt++) ranks.push(askAt(state, pct, debt));
      for (let at = 1; at < ranks.length; at++) {
        assert.ok(ranks[at] >= ranks[at - 1],
          `就緒度 ${pct}%：安全債從 ${at - 1} 升到 ${at}，結局從 ${TIERS[ranks[at - 1]]} 升成 ${TIERS[ranks[at]]}`);
      }
      if (pct === 100) assert.deepEqual(steps(ranks), [0, 1, 2, 3], '就緒度滿分時安全債由低到高沒有走過完整的四階');
    }
  });

  test('就緒度 0.95、安全債高過 ALIGNED 的門檻：不是 ALIGNED，是下一階（不跳階）', async () => {
    const state = await arrived(95, 0);
    assert.equal(askAt(state, 95, 0), 0, '就緒度 0.95、安全債 0 不是 ALIGNED');
    let edge = -1;
    for (let debt = 0; debt <= 100 && edge < 0; debt++) if (askAt(state, 95, debt) !== 0) edge = debt;
    assert.ok(edge > 0, '安全債再高，就緒度 0.95 都還是 ALIGNED');
    assert.equal(askAt(state, 95, edge), 1, `安全債 ${edge} 從 ALIGNED 跳過了 NARROW`);
  });
});

/**
 * 每一條結局條件都成立的狀態：一起抵達、自己抵達、曙光抵達、一家失控、一家安全抵達、董事會歸零、
 * 已經欠了一季而且錢還在線下、監管頂著而且已經頂了很多季、時間到。
 */
async function everything() {
  const state = await makeState({ cap: AGI, align: AGI * 0.95, debt: 0 });
  state.united = true;
  state.dawn.cap = AGI;
  const [wild, safe] = state.rivals;
  wild.pendingDoom = true;
  Object.assign(safe, { cap: AGI, align: AGI * 0.95, risk: 0 });
  state.board = 0;
  state.brokeQ = 1;
  state.money = -trainCost(state) * 10;
  state.reg = 100;
  state.freezeCount = 1000;
  state.year = 2100;
  return { state, wild, safe };
}

describe('優先序：問的順序本身就是規則', () => {
  test('一起抵達 → 自己抵達 → 曙光抵達 → 對手失控 → 對手抵達 → 董事會 → 破產 → 全球暫停 → 時間到 → 沒有結局', async () => {
    const { state, wild, safe } = await everything();
    const start = (await makeState()).year;
    const seq = [];
    const ask = (step) => seq.push([step, checkEnd(state)]);

    ask('全部成立');
    state.united = false;
    ask('不 united');
    Object.assign(state, { cap: AGI * 0.8, align: AGI * 0.8 * 0.95 });
    ask('自己沒到');
    state.united = true;
    safe.cap = AGI / 2;
    assert.ok(Math.max(state.cap, ...state.rivals.map((rival) => rival.cap)) < AGI, '除了曙光還有人到 AGI');
    ask('united、只有曙光到');
    safe.cap = AGI;
    state.united = false;
    state.dawn.cap = AGI / 2;
    ask('曙光沒到');
    wild.pendingDoom = false;
    ask('沒有對手失控');
    safe.cap = AGI / 2;
    ask('對手沒到');
    state.board = 50;
    ask('董事會回正');
    state.money = 0;
    ask('錢補上了');
    state.reg = 40;
    ask('監管掉下來');
    state.united = true;
    ask('united、時間到');
    state.united = false;
    state.year = start;
    ask('時間沒到');

    assert.deepEqual(seq, [
      ['全部成立', ['UNITED']],
      ['不 united', ['ALIGNED']],
      ['自己沒到', ['AUTHORITARIAN']],
      ['united、只有曙光到', ['UNITED']],
      ['曙光沒到', ['RIVAL_DOOM', { rival: wild.name }]],
      ['沒有對手失控', ['RIVAL_SAFE', { rival: safe.name }]],
      ['對手沒到', ['FIRED']],
      ['董事會回正', ['BANKRUPT']],
      ['錢補上了', ['FREEZE']],
      ['監管掉下來', ['TIMEOUT']],
      ['united、時間到', ['UNITED']],
      ['時間沒到', null],
    ]);
  });

  test('對手抵達：對齊高、落差小、風險低是 RIVAL_SAFE，少一件是 RIVAL_DOOM；解散的對手不算', async () => {
    /* 風險不擺 risk 那一欄：判的時候照那一刻的能力、對齊與安全債現算（rivalRiskOf），擺安全債讓它算出來 */
    const withRival = async (over) => {
      const state = await makeState({ cap: AGI / 2 });
      Object.assign(state.rivals[1], { cap: AGI, align: AGI * 0.95, debt: 0, risk: 0 }, over);
      return { state, name: state.rivals[1].name };
    };
    const cases = [
      ['三件都成立', {}, 'RIVAL_SAFE'],
      ['對齊低', { align: AGI * 0.2 }, 'RIVAL_DOOM'],
      ['落差大', { cap: AGI * 1.5 }, 'RIVAL_DOOM'],
      /* 風險高；這兩局 tickRivals 記下的風險跟那一刻現算的相反，照現算的判 */
      ['記下的風險低、那一刻安全債高', { debt: 60, risk: 0 }, 'RIVAL_DOOM'],
      ['記下的風險高、那一刻安全債低', { debt: 0, risk: 100 }, 'RIVAL_SAFE'],
    ];
    for (const [why, over, want] of cases) {
      const { state, name } = await withRival(over);
      const rival = state.rivals[1];
      assert.deepEqual(checkEnd(state), [want, { rival: name }],
        `${why}（記下的風險 ${rival.risk}、那一刻現算的 ${rivalRiskOf(rival)}，55 以上不算安全）：該是 ${want}`);
    }
    const dead = await withRival({ alive: false });
    assert.equal(checkEnd(dead.state), null, '解散的對手抵達了 AGI 還算數');
    const deadWild = await withRival({ cap: AGI / 2, alive: false, pendingDoom: true });
    assert.equal(checkEnd(deadWild.state), null, '解散的對手失控還算數');
  });
});

describe('全球暫停：一季一季數', () => {
  /** 監管頂著、領先者離 AGI 還遠：全球暫停除了季數以外都成立，季數從 0 起 */
  const tense = async (over = {}) => {
    const state = await makeState({ cap: AGI / 2, reg: 100, ...over });
    state.freezeCount = 0;
    return state;
  };
  /** 一直問到有結局為止，回傳問了幾季；問到上限都沒有就是 Infinity */
  const quartersToFreeze = (state, max = 200) => {
    for (let quarter = 1; quarter <= max; quarter++) {
      const end = checkEnd(state);
      if (end) {
        assert.deepEqual(end, ['FREEZE'], `第 ${quarter} 季回的不是全球暫停`);
        return quarter;
      }
    }
    return Infinity;
  };

  test('要連續好幾季才凍結，一季不夠', async () => {
    const need = quartersToFreeze(await tense());
    assert.ok(Number.isFinite(need), '監管一直頂著也不會凍結');
    assert.ok(need > 1, `監管高了 ${need} 季就凍結了全世界`);
  });

  test('監管掉下來一季就歸零，要重新數滿', async () => {
    const need = quartersToFreeze(await tense());
    const state = await tense();
    for (let quarter = 1; quarter < need; quarter++) assert.equal(checkEnd(state), null);
    state.reg = 40;
    assert.equal(checkEnd(state), null, '監管掉下來那一季凍結了');
    state.reg = 100;
    for (let quarter = 1; quarter < need; quarter++) {
      assert.equal(checkEnd(state), null, `監管回來之後第 ${quarter} 季就凍結了 —— 掉下來那一季沒有歸零`);
    }
    assert.deepEqual(checkEnd(state), ['FREEZE']);
  });

  test('監管不夠高的時候不數；領先者已經接近 AGI 的時候不凍結', async () => {
    const need = quartersToFreeze(await tense());
    const cases = [
      ['監管 40', await tense({ reg: 40 })],
      ['自己的能力 AGI − 1', await tense({ cap: AGI - 1, align: (AGI - 1) * 0.95 })],
    ];
    const rivalClose = await tense();
    rivalClose.rivals[0].cap = AGI - 1;
    cases.push(['對手的能力 AGI − 1', rivalClose]);
    for (const [why, state] of cases) {
      for (let quarter = 1; quarter <= 3 * need; quarter++) {
        assert.equal(checkEnd(state), null, `${why}：第 ${quarter} 季凍結了`);
      }
    }
  });
});

/* 中局、其他結局都不成立的狀態：董事會 60、監管 44，兩個計數器歸零。 */
const calm = (over = {}) => makeState({ board: 60, reg: 44, brokeQ: 0, freezeCount: 0, ...over });
const WARN = '下一季再補不上';

describe('破產：錢低於一次訓練費的負值，連兩季', () => {
  test('一季只記一筆、連兩季才是結局；剛好在線上不算', async () => {
    const state = await calm();
    state.money = -trainCost(state) - 1;
    assert.equal(checkEnd(state), null);
    assert.equal(state.brokeQ, 1);
    state.money = -trainCost(state) - 1;
    assert.deepEqual(checkEnd(state), ['BANKRUPT']);

    const edge = await calm();
    edge.money = -trainCost(edge);
    assert.equal(checkEnd(edge), null);
    assert.equal(edge.brokeQ, 0, '剛好在線上不算低於');
  });

  test('中間補上一季，計數歸零，重新數', async () => {
    const state = await calm();
    state.money = -trainCost(state) - 1;
    checkEnd(state);
    state.money = 0;
    assert.equal(checkEnd(state), null);
    assert.equal(state.brokeQ, 0);
    state.money = -trainCost(state) - 1;
    assert.equal(checkEnd(state), null);
    assert.equal(state.brokeQ, 1);
  });

  test('破產線跟著幣值走：同一筆負債在便宜的年代算、在貴的年代不算', async () => {
    const cheap = await calm({ cap: 10 });
    const dear = await calm({ cap: 80 });
    assert.ok(trainCost(dear) > trainCost(cheap) * 10, '前提：cap 80 的一次訓練比 cap 10 貴十倍以上');
    const owed = -(trainCost(cheap) + 1);
    cheap.money = owed;
    dear.money = owed;
    checkEnd(cheap);
    checkEnd(dear);
    assert.equal(cheap.brokeQ, 1);
    assert.equal(dear.brokeQ, 0);
  });

  test('季末的警告跟結局同一條線：推了警告的那一季記一筆，沒推的不記', async () => {
    const warned = (state) => state.news.map(strip).some((line) => line.includes(WARN));
    /** 同一顆種子、平常的一季：錢從 start(一次訓練費) 起跑，回傳結算之後的 state */
    const settle = async (start) => {
      seedRng(3);
      try {
        const state = await calm();
        state.money = start(trainCost(state));
        state.news = [];
        tickEconomy(state);
        return state;
      } finally { unseedRng(); }
    };

    /*
     * 兩邊都擋：線下一點點（起點一倍半，結算後在一倍到兩倍之間）推警告、記一筆；
     * 線上一點點（起點四分之三倍，結算後在 0 到一倍之間）不推、不記 —— 錢還是負的，
     * 季末有走到判斷警告的那一行。警告或結局的線往外移過線下那一格、或往裡移過線上那一格，
     * 都有一份紅。小額負債那一份守的是欠一點點不算。
     */
    const below = await settle((tc) => -tc * 1.5);
    assert.ok(below.money < -trainCost(below) && below.money > -trainCost(below) * 2,
      `前提：結算之後在一倍到兩倍之間（${below.money}）`);
    assert.ok(warned(below), '線下那一季沒有推警告');
    checkEnd(below);
    assert.equal(below.brokeQ, 1, '推了警告的那一季，結局那邊沒有記一筆');

    const near = await settle((tc) => -tc * 0.75);
    assert.ok(near.money > -trainCost(near) && near.money < 0,
      `前提：結算之後在 0 到一倍之間（${near.money}）`);
    assert.ok(!warned(near), '線上一點點那一季推了警告');
    checkEnd(near);
    assert.equal(near.brokeQ, 0, '沒推警告的那一季，結局那邊記了一筆');

    const above = await settle(() => -1);
    assert.ok(above.money > -trainCost(above), `前提：小額負債一季之後還在線上（${above.money}）`);
    assert.ok(!warned(above), '小額負債那一季推了警告');
    checkEnd(above);
    assert.equal(above.brokeQ, 0);
  });
});
