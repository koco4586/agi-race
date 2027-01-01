import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

/*
 * 結局頁「你沒有走到的那些」只念這一局條件沒成立過的傳奇。
 *
 * 條件成立 ＝ legends.mjs 的 legendReady（needs 成立、而且 p × want 過池子的門檻）；
 * 瑞德是 reid.mjs 的 reidReady。季中成立過的記在 state.legendReady —— checkOtherLegends 與
 * checkLegend 每季一開頭記，名額滿、早期阻尼照記 —— 終局成立也算。名額滿、局先結束、機率沒抽到的
 * 那一位，錯過句寫「這一局你沒有做到」的那件事其實做了，所以不念。
 *
 *   L1  季中記過的不念
 *   L2  條件沒成立過的念，名牌底下是它的錯過句
 *   L3  沒記過、終局成立的也不念：起飛、園區、杭州那一格讀 alt、選了無償但沒來、瑞德、名額滿
 *   L4  開頭那一句的上限照這一局讀（沒有 Jeff 2 位、有 Jeff 4 位），「其餘那 M 位」是候選人數
 *   L5  一位候選都沒有就不印那一句，事件與歷史級那兩句照印
 *   L6  每季的兩支傳奇檢查在名額、早期阻尼與 turn 16 的閘之前就記
 *   L7  十四位的錯過句與開頭那一句在 46 與 98 欄都不超寬
 *
 * 「空白終局」把讓條件成立的欄位壓到底：十三位與瑞德的條件都不成立（L1 先斷言這件事）。
 * 陪念的是 needs 不成立的兩位（曙光沒揭露、沒公開呼籲過），L3 動到的欄位推不動它們。
 */

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, strip, wrap } = U;
await import('../../src/registry.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { LEGENDS, checkOtherLegends, legendReady } = await import('../../src/legends/legends.mjs');
const { REID, checkLegend, reidReady } = await import('../../src/storylines/reid.mjs');
const { missOf, missedLines, nameplateLines } = await import('../../src/missed.mjs');
const { honorOf } = await import('../../src/roster.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');

const POOL = [...LEGENDS, REID];
const IDS = POOL.map((who) => who.id);
const WHO = Object.fromEntries(POOL.map((who) => [who.id, who]));
/* 陪念的兩位；目標就是其中一位時換另外兩位（也是 needs 不成立的） */
const PAIR = ['voloshin', 'yoon'];
const SPARE = ['boateng', 'kerr'];
const pairFor = (id) => (PAIR.includes(id) ? SPARE : PAIR);

function blank(origin = 'garage') {
  const state = newGame(COMPANY_BY_KEY[origin], DIFFS.normal);
  Object.assign(state, {
    cap: 0, align: 0, compute: 0, talent: 0, mood: 0, trust: 0, reg: 0, accord: 0,
    turn: 0, stage: 0, goodMilestones: 0, staff: [], debt: 100,
  });
  return state;
}
const ready = (state, who) => (who === REID ? reidReady(state) : legendReady(state, who));
function mark(state, ids) { for (const id of ids) state.legendReady[id] = true; }
const others = (...keep) => IDS.filter((id) => !keep.includes(id));

/** 一位的名牌，照那一局的年份（頭銜走 honorOf，跟 missedLines(state) 同一個年份） */
function plateOf(who, state) {
  const m = who.m || who;
  return nameplateLines({ ...m, honor: honorOf(state, m) });
}
/** lines 是 missedLines(state) 印的：印出來的名牌是哪幾位（照 IDS 的順序） */
function shown(lines, state) {
  const text = lines.map((line) => strip(line));
  return IDS.filter((id) => text.includes(strip(plateOf(WHO[id], state)[0])));
}
/** 開頭那一句去色碼、去空白接起來 */
const flat = (lines) => lines.map((line) => strip(line)).join('').replace(/\s+/g, '');
const num = (lines, re) => { const hit = flat(lines).match(re); return hit ? +hit[1] : null; };
const CAP_RE = /一局最多就是(\d+)位/;
const REST_RE = /其餘那(\d+)位/;

async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  U.syncW();
  try { return await fn(); } finally { delete process.env.COLS; U.syncW(); }
}

/** L2 的那一頁：只留它與一位陪念沒記 */
function twoLeft(id) {
  const mate = pairFor(id)[0];
  const state = blank();
  mark(state, others(id, mate));
  return { state, mate };
}

describe('結局頁只念條件沒成立過的傳奇', () => {
  test('L1 季中記過的不念（十四位逐一）', () => {
    for (const origin of ['garage', 'hangzhou']) {
      const state = blank(origin);
      assert.deepEqual(POOL.filter((who) => ready(state, who)).map((who) => who.id), [],
        origin + '：空白終局有人條件成立');
    }
    for (const id of IDS) {
      const pair = pairFor(id);
      const state = blank();
      mark(state, others(...pair));
      assert.deepEqual(shown(missedLines(state), state), IDS.filter((k) => pair.includes(k)),
        id + ' 記過了，念的不是只有陪念的兩位');
    }
  });

  test('L2 條件沒成立過的念，名牌底下是它的錯過句（十四位逐一）', () => {
    for (const id of IDS) {
      const { state, mate } = twoLeft(id);
      const lines = missedLines(state);
      assert.deepEqual(shown(lines, state), IDS.filter((k) => k === id || k === mate), id + ' 沒有被念');
      const who = WHO[id];
      const plate = plateOf(who, state);
      const body = wrap(missOf(state, who), U.screenW - 10).map((line) => '     ' + C.gray + line + C.reset);
      const at = lines.indexOf(plate[0]);
      assert.deepEqual(lines.slice(at, at + plate.length + body.length), [...plate, ...body],
        id + ' 的名牌底下不是它的錯過句');
    }
  });

  test('L3 沒記過、終局成立的也不念', () => {
    const cases = [
      ['marchetti 起飛', 'marchetti', blank(), { takeoff: true, align: 60 }],
      ['asante 園區', 'asante', blank(), { stargate: true, compute: 90 }],
      ['halvorsen 杭州那一格完整開源兩次', 'halvorsen', blank('hangzhou'), { osCount: 2, osPicks: ['full', 'full'], trust: 72 }],
      ['jdean 選了無償但沒來', 'jdean', blank(), { cancerGift: 2 }],
      ['reid', 'reid', blank(), { cap: 30, openReports: 5 }],
      ['asante 名額滿', 'asante', blank(), { stargate: true, compute: 90, legends: { bengio: true, hassabis: true } }],
    ];
    for (const [name, id, state, over] of cases) {
      Object.assign(state, over);
      assert.ok(ready(state, WHO[id]), name + '：終局條件沒有成立');
      mark(state, others(id, 'voloshin'));
      assert.deepEqual(shown(missedLines(state), state), ['voloshin'], name + '：條件成立了還念');
    }
  });

  test('L4 開頭那一句：上限沒有 Jeff 2 位、有 Jeff 4 位，其餘那 M 位是候選人數', () => {
    const three = ['voloshin', 'yoon', 'boateng'];
    const plain = blank();
    plain.legends.bengio = true;
    mark(plain, others(...three));
    let lines = missedLines(plain);
    assert.equal(num(lines, CAP_RE), 2, '沒有 Jeff 的上限');
    assert.equal(num(lines, REST_RE), 3, '三位候選');

    const dean = blank();
    Object.assign(dean, { cancerGift: 2, legends: { bengio: true, jdean: true } });
    mark(dean, others(...three));
    lines = missedLines(dean);
    assert.equal(num(lines, CAP_RE), 4, 'Jeff 來了的上限');
    assert.equal(num(lines, REST_RE), 3, '三位候選');

    mark(dean, ['yoon', 'boateng']);
    lines = missedLines(dean);
    assert.equal(num(lines, REST_RE), 1, '一位候選');
    assert.deepEqual(shown(lines, dean), ['voloshin']);
  });

  test('L5 一位候選都沒有：不印那一句、沒有名牌，事件與歷史級那兩句照印', () => {
    const state = blank();
    mark(state, IDS);
    const lines = missedLines(state);
    const text = flat(lines);
    assert.ok(!text.includes('傳奇的人來了'), '零位還印那一句');
    assert.deepEqual(shown(lines, state), []);
    assert.ok(text.includes('這一局你經歷了'), '事件那一句不見了');
    assert.ok(text.includes('歷史級的時刻你走到'), '歷史級那一句不見了');
  });
});

describe('每季記條件成立', () => {
  test('L6 checkOtherLegends 與 checkLegend 在名額、早期阻尼與 turn 16 的閘之前就記', async () => {
    const full = blank();
    Object.assign(full, { takeoff: true, align: 60, turn: 20, legends: { bengio: true, hassabis: true } });
    await checkOtherLegends(full);
    assert.equal(full.legendReady.marchetti, true, '名額滿的那一季沒有記');
    assert.deepEqual(Object.keys(full.legends).sort(), ['bengio', 'hassabis'], '名額滿了還有人來');

    const early = blank();
    Object.assign(early, { takeoff: true, align: 60, turn: 5 });
    await checkOtherLegends(early);
    assert.equal(early.legendReady.marchetti, true, 'turn 8 之前（早期阻尼 0）沒有記');
    assert.deepEqual(early.legends, {});

    const none = blank();
    await checkOtherLegends(none);
    await checkLegend(none);
    assert.deepEqual(none.legendReady, {}, '條件不成立也記了');

    const soon = blank();
    Object.assign(soon, { cap: 30, openReports: 5, turn: 10 });
    await checkLegend(soon);
    assert.equal(soon.legendReady.reid, true, 'turn 16 之前瑞德沒有記');
    assert.equal(soon.reid, false);

    const crowded = blank();
    Object.assign(crowded, { cap: 30, openReports: 5, turn: 20, legends: { bengio: true, hassabis: true } });
    await checkLegend(crowded);
    assert.equal(crowded.legendReady.reid, true, '名額滿的那一季瑞德沒有記');
    assert.equal(crowded.reid, false);
  });
});

describe('寬度', () => {
  test('L7 46 與 98 欄：十四位的錯過句、上限 2 位與 4 位的開頭那一句都不超寬', async () => {
    const over = [];
    /* 歷史級全記成看過，那一段不印：這裡只量傳奇那一段 */
    const check = (cols, tag, state) => {
      for (const h of HISTORICS) state.seen[h.id] = true;
      const lines = missedLines(state);
      for (const line of lines) {
        const width = displayWidth(strip(line));
        if (width > U.screenW) over.push(cols + ' 欄　' + tag + '　' + width + ' 欄　' + strip(line).slice(0, 30));
      }
      return lines;
    };
    for (const cols of [46, 98]) await atCols(cols, () => {
      for (const id of IDS) check(cols, id, twoLeft(id).state);
      const plain = blank();
      plain.legends.bengio = true;
      const dean = blank();
      Object.assign(dean, { cancerGift: 2, legends: { bengio: true, jdean: true } });
      for (const state of [plain, dean]) {
        mark(state, others('voloshin', 'yoon'));
        const lines = check(cols, '開頭那一句', state);
        assert.ok(num(lines, CAP_RE) !== null, cols + ' 欄：沒有印開頭那一句');
      }
    });
    assert.deepEqual(over, [], over.join('\n  '));
  });
});
