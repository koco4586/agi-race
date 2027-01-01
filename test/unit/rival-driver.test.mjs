import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, enableAuto, makeState, srcFiles } from '../helpers.mjs';

/*
 * 對手事件的驅動器（rivals.mjs 的 rivalEvent），一律餵假池。
 *
 * 檢查驅動器自己的規則：估值一季最多推一階；升級是鍊式的；升級格的 when 不成立就不演；
 * 一季最多演一格、每一家各自冷卻兩季；多家夠格挑分數超出門檻最多的那一家；走到第三級的家不擋別家；
 * 解散的家不演；第三級那一格按到 accept 才升，沒有 accept 就升不上去、也不再問；升級格優先於拜訪格；
 * 拜訪格只給停在第二級的家、照 n 一次一格、一家最多兩次；判斷本身一次亂數都不抽。
 * 結算頁讀的帳：升級那一刻記進 relAt，演一格前後量到的差記進 relGave / relGot。
 * 最後一組掃原始碼：state.rel 只有驅動器寫，對手的內容檔不碰共管進度、不直接寫 agg。
 *
 * 演一格會走 choiceEvent 的 select()，所以 enableAuto() 要在任何模組載入之前。
 * 假事件都只有一個選項，無人值守按到的一定是第 0 個。
 */
enableAuto();

const { THRESH, VAL_AT, rivalEvent } = await import('../../src/rivals.mjs');
const { valuation } = await import('../../src/derive.mjs');
const { effect } = await import('../../src/events.mjs');
const { rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');

const KEYS = ['helion', 'changming', 'aurelian', 'covenant'];
const NONE = { events: [], visits: [] };
/* 四家都遠高過第一級門檻：Heliacal 85（估值第三階）、長明 99、Antecessor 99、Signatory 128（對齊研究 5 次，那一項是 0）。 */
const HOT = { valTier: 3, lead: 99, osOpen: 99, marks: { open: 32, mend: 16 }, acts: { align: 5 } };
const rel = (over) => ({ helion: 0, changming: 0, aurelian: 0, covenant: 0, ...over });

/* 這一刻玩家領先長明多少就是長明的分數：把長明的能力擺成玩家能力減 lead（lead 大過玩家能力的時候是負的，只為了擺出分數） */
const leadBy = (state, lead) => { state.rivals.find((rival) => rival.key === 'changming').cap = state.cap - lead; };
/* 一局：over 照 makeState 給，lead 是長明的分數；沒給 lead 是 0，長明在第一級門檻 20 以下，只有要它來的那幾條才給 */
async function stateOf({ lead = 0, ...over } = {}) {
  const state = await makeState(over);
  leadBy(state, lead);
  return state;
}

/* 一格假事件：一個選項，按下去什麼都不動。 */
const fake = (id, co, extra = {}) => ({
  id, co, kicker: '測試', t: id, b: ['一行。'],
  opts: [{ label: '好', hint: '', fx: () => '' }], ...extra,
});
const up = (id, co, lvl, extra) => fake(id, co, { lvl, ...extra });
const visit = (id, co, n) => fake(id, co, { n });
/* 一格假事件，唯一的選項跑 decl 那份效果宣告；mark 是空陣列，不推側寫。 */
const paid = (id, co, decl, extra) => fake(id, co, { opts: [{ label: '好', hint: '', fx: effect(decl), mark: [] }], ...extra });
const played = (state, id) => state.ledger.filter((row) => row.id === id).length;
const alive = (state, key, v) => { state.rivals.find((rival) => rival.key === key).alive = v; };

/* 跑 n 季，回傳每一季演了哪一格（沒演就是 -）。 */
async function quarters(state, pools, n) {
  const log = [];
  for (let i = 0; i < n; i++) {
    const before = state.ledger.length;
    await rivalEvent(state, pools);
    log.push(state.ledger.slice(before).map((row) => row.id).join() || '-');
  }
  return log;
}

describe('估值階：一季最多推一階', () => {
  test('門檻是 VAL_AT[valTier]：跨過 $2T、還沒到 $20T 的時候停在第一階', async () => {
    const state = await makeState({ licQ: 3e4 });
    assert.ok(valuation(state) >= VAL_AT[0] && valuation(state) < VAL_AT[1], '前提：估值在 $2T 與 $20T 之間');
    await quarters(state, NONE, 3);
    assert.equal(state.valTier, 1);
  });

  test('估值一次跨過三階，也要三季才推到第三階，之後不再動', async () => {
    const state = await makeState({ licQ: 1e6 });
    assert.ok(valuation(state) >= VAL_AT[2], '前提：估值已經過了 $80T');
    const tiers = [];
    for (let i = 0; i < 4; i++) {
      await rivalEvent(state, NONE);
      tiers.push(state.valTier);
    }
    assert.deepEqual(tiers, [1, 2, 3, 3]);
  });
});

describe('鍊式：一季最多升一級', () => {
  test('rel 全 0、分數同時跨過三道門檻：只演第一級那一格，rel 變 1', async () => {
    const state = await stateOf({ lead: 99 });
    const pools = { events: [up('cm3', 'changming', 3), up('cm2', 'changming', 2), up('cm1', 'changming', 1)],
      visits: [] };
    await rivalEvent(state, pools);
    assert.deepEqual(['cm1', 'cm2', 'cm3'].map((id) => played(state, id)), [1, 0, 0],
      '長明三格各演了幾次：長明的分數是驅動器演格那一刻玩家領先它多少（這一局擺成領先 99，三道門檻都過），'
      + '一季只該演第一級那一格');
    assert.deepEqual(state.rel, rel({ changming: 1 }), '長明演了第一級那一格，應該只升到第一級');
  });
});

describe('升級格的 when', () => {
  test('when 不成立的那一格分數再高也不演；when 成立的那一格照演', async () => {
    const state = await stateOf({ valTier: 3, lead: 99 });
    const pools = { events: [up('cm1', 'changming', 1, { when: () => false }), up('hel1', 'helion', 1, { when: () => true })],
      visits: [] };
    assert.deepEqual(await quarters(state, pools, 4), ['hel1', '-', '-', '-'], '長明超出 79、Heliacal 超出 45');
    assert.deepEqual(state.rel, rel({ helion: 1 }), '只有 Heliacal 的格演了，應該只有它升到第一級');
  });
});

describe('節流：一季一格、每一家各自冷卻兩季', () => {
  test('四家同時夠格：一季只演一格，挑分數超出門檻最多的那一家', async () => {
    const state = await stateOf(HOT);
    const pools = { events: KEYS.map((key) => up(key + '1', key, 1)), visits: [] };
    assert.deepEqual(await quarters(state, pools, 1), ['covenant1'], 'Signatory 超出 88，其餘 79 / 64 / 45');
    assert.deepEqual(state.rel, rel({ covenant: 1 }), '只有 Signatory 演了，應該只有它升到第一級');
  });

  test('同分照 state.rivals 的順序，不照池子的順序', async () => {
    const state = await stateOf({ valTier: 3, lead: 65 });
    const pools = { events: [up('cm1', 'changming', 1), up('hel1', 'helion', 1)], visits: [] };
    assert.deepEqual(await quarters(state, pools, 1), ['hel1'], '兩家都超出 45');
  });

  test('同一家演完之後兩季不再演，第三季才輪到它的下一級', async () => {
    const state = await stateOf({ lead: 99 });
    const pools = { events: [up('cm1', 'changming', 1), up('cm2', 'changming', 2)], visits: [] };
    assert.deepEqual(await quarters(state, pools, 4), ['cm1', '-', '-', 'cm2'], '長明演完第一級冷卻兩季，第四季才演第二級');
  });

  test('逐家判，不是取最大值：長明冷卻中，Heliacal 照演', async () => {
    const state = await stateOf({ valTier: 3, lead: 99 });
    const pools = { events: [up('cm1', 'changming', 1), up('cm2', 'changming', 2), up('hel1', 'helion', 1)],
      visits: [] };
    assert.deepEqual(await quarters(state, pools, 4), ['cm1', 'hel1', '-', 'cm2'], '長明冷卻的那兩季，Heliacal 照樣輪得到');
  });
});

describe('第三級與解散', () => {
  test('一家走到第三級，其餘三家的第三級那一格照演；那一家解散之後也一樣', async () => {
    const pools = { events: ['helion', 'changming', 'covenant'].map((key) => up(key + '3', key, 3)), visits: [] };
    const control = await stateOf({ ...HOT, rel: rel({ helion: 2, changming: 2, aurelian: 2, covenant: 2 }) });
    assert.deepEqual(await quarters(control, pools, 1), ['changming3'], '對照組：沒有鎖的時候第三級演得出來');

    const state = await stateOf({ ...HOT, rel: rel({ helion: 2, changming: 2, aurelian: 3, covenant: 2 }) });
    const log = await quarters(state, pools, 6);
    alive(state, 'aurelian', false);
    log.push(...await quarters(state, pools, 6));
    assert.deepEqual(log.filter((id) => id !== '-'), ['changming3', 'covenant3', 'helion3'],
      'Antecessor 在第三級（後來解散），其餘三家的第三級格照分數高低各演一次');
    assert.deepEqual(state.rel, rel({ helion: 2, changming: 2, aurelian: 3, covenant: 2 }),
      '三家的第三級格都沒有 accept，等級應該都留在第二級、Antecessor 留在第三級');
  });

  test('解散的家不演，別家照演', async () => {
    const state = await stateOf(HOT);
    alive(state, 'covenant', false);
    const pools = { events: KEYS.map((key) => up(key + '1', key, 1)), visits: [] };
    assert.deepEqual(await quarters(state, pools, 8), ['changming1', 'aurelian1', 'helion1', '-', '-', '-', '-', '-'],
      'Signatory 解散了不演，另外三家照分數高低一季一家');
    assert.equal(state.rel.covenant, 0, '解散的 Signatory 等級應該留在 0');
  });
});

describe('第三級那一格要按到 accept', () => {
  test('沒有 accept 的第三級格升不上去：演一次、seen 寫了、rel 留在 2、之後不再演', async () => {
    const state = await makeState({ valTier: 3, rel: rel({ helion: 2 }) });
    const pools = { events: [up('hel3', 'helion', 3)], visits: [] };
    await quarters(state, pools, 6);
    assert.equal(played(state, 'hel3'), 1);
    assert.equal(state.seen.hel3, true);
    assert.equal(state.rel.helion, 2);
  });

  test('對照組：accept 指到按下去的那一項就升到第三級', async () => {
    const state = await makeState({ valTier: 3, rel: rel({ helion: 2 }) });
    await rivalEvent(state, { events: [up('hel3', 'helion', 3, { accept: 0 })], visits: [] });
    assert.equal(state.rel.helion, 3);
  });
});

describe('拜訪格', () => {
  test('第一級的家不來；別家有升級格夠格的那一季不看拜訪，分數再高也一樣', async () => {
    const state = await stateOf({ valTier: 1, lead: 99, rel: rel({ changming: 2, aurelian: 1 }) });
    const pools = { events: [up('hel1', 'helion', 1)],
      visits: [visit('cm_v1', 'changming', 1), visit('aur_v1', 'aurelian', 1)] };
    assert.deepEqual(await quarters(state, pools, 6), ['hel1', 'cm_v1', '-', '-', '-', '-'],
      'Heliacal 的升級格剛好到門檻（超出 0），長明的拜訪格超出 70，仍然是升級格先');
  });

  test('多家都能來：分數超出第二級門檻最多的那一家先來', async () => {
    const state = await stateOf({ valTier: 3, lead: 99, rel: rel({ helion: 2, changming: 2 }) });
    const pools = { events: [], visits: [visit('hel_v1', 'helion', 1), visit('cm_v1', 'changming', 1)] };
    assert.deepEqual(await quarters(state, pools, 2), ['cm_v1', 'hel_v1'], '長明超出 70、Heliacal 超出 25');
  });

  test('一家最多來兩次：照 n 的順序一次一格，第二次要等那一家的冷卻過', async () => {
    const state = await stateOf({ lead: 45, rel: rel({ changming: 2 }) });
    const pools = { events: [],
      visits: [visit('cm_v3', 'changming', 3), visit('cm_v2', 'changming', 2), visit('cm_v1', 'changming', 1)] };
    assert.deepEqual(await quarters(state, pools, 9), ['cm_v1', '-', '-', 'cm_v2', '-', '-', '-', '-', '-'],
      '池子裡 n = 3 的那一格永遠不演');
    assert.equal(state.relTrades.changming, 2, '長明應該來了兩次');
  });

  test('走到第三級之後不再來；同一家的升級格與拜訪格同一季夠格，升級先', async () => {
    const state = await stateOf({ lead: THRESH.changming[2] - 5, rel: rel({ changming: 2 }) });
    const pools = { events: [up('cm3', 'changming', 3, { accept: 0 })],
      visits: [visit('cm_v1', 'changming', 1), visit('cm_v2', 'changming', 2)] };
    const log = await quarters(state, pools, 1);
    leadBy(state, 99);
    log.push(...await quarters(state, pools, 8));
    assert.deepEqual(log, ['cm_v1', '-', '-', 'cm3', '-', '-', '-', '-', '-'],
      `長明 ${THRESH.changming[2] - 5} 還不到第三級門檻 ${THRESH.changming[2]}，先來一次；推到 99 之後第三級與第二次拜訪同一季夠格`);
    assert.deepEqual([state.rel.changming, state.relTrades.changming], [3, 1], '長明應該升到第三級、只來過一次');
  });
});

describe('結算頁讀的帳：relAt / relGave / relGot', () => {
  /* 年季刻意不是從 turn 換算得出的那一組：記的是那一刻 state 上的值，不是公式。 */
  const WHEN = { turn: 30, year: 2031, q: 2 };
  const AT = { turn: 30, y: 2031, q: 2 };

  test('升級格演完 relAt[家][新等級] 是那一刻的 turn / year / q；拜訪格不寫 relAt', async () => {
    const state = await stateOf({ ...WHEN, lead: 99, rel: rel({ helion: 2 }) });
    await rivalEvent(state, { events: [up('cm1', 'changming', 1)], visits: [] });
    assert.deepEqual(state.relAt.changming, { 1: AT }, '長明升到第一級，relAt 應該記那一刻的 turn / year / q');
    await rivalEvent(state, { events: [], visits: [visit('hel_v1', 'helion', 1)] });
    assert.equal(state.relTrades.helion, 1, '前提：拜訪格演了');
    assert.deepEqual(state.relAt.helion, {}, '拜訪格不該寫 relAt');
  });

  test('第三級按的不是 accept 那一項：relAt 不寫第三級、帳照記；按到 accept 才寫', async () => {
    const state = await makeState({ ...WHEN, valTier: 3, rel: rel({ helion: 2 }) });
    await rivalEvent(state, { events: [paid('hel3', 'helion', { trust: -4 }, { lvl: 3, accept: 1 })], visits: [] });
    assert.equal(state.rel.helion, 2, '前提：沒有升上去');
    assert.deepEqual(state.relAt.helion, {});
    assert.deepEqual(state.relGave.helion, { trust: -4 });
    const control = await makeState({ ...WHEN, valTier: 3, rel: rel({ helion: 2 }) });
    await rivalEvent(control, { events: [up('hel3', 'helion', 3, { accept: 0 })], visits: [] });
    assert.deepEqual(control.relAt.helion, { 3: AT });
  });

  test('往下的 trust 記進 relGave；往上的 compute 與往下的 debt 記進 relGot', async () => {
    const state = await stateOf({ lead: 99 });
    await rivalEvent(state, { events: [paid('cm1', 'changming', { trust: -4, compute: 3, debt: -8 }, { lvl: 1 })],
      visits: [] });
    assert.deepEqual(state.relGave.changming, { trust: -4 }, '往下的信任應該記進你付出去的那一本');
    assert.deepEqual(state.relGot.changming, { compute: 3, debt: -8 }, '往上的算力與往下的安全債應該記進它給你的那一本');
  });

  test('記的是量到的差，不是宣告的數：trust 只剩 2 的時候宣告 -4，記 -2', async () => {
    const state = await stateOf({ lead: 99, trust: 2 });
    await rivalEvent(state, { events: [paid('cm1', 'changming', { trust: -4 }, { lvl: 1 })], visits: [] });
    assert.deepEqual(state.relGave.changming, { trust: -2 }, '信任只剩 2、宣告 -4：記的應該是量到的 -2');
  });

  /* 內容寫 state 不收邊界，choiceEvent 裡的 clampAll 才收；收掉的那一段不是這一格給的或拿的。 */
  test('演之前就超出邊界的值被收回來，那一段不進帳：人才 107.2、董事會信心 104，空宣告', async () => {
    const state = await stateOf({ lead: 99, talent: 107.2, board: 104 });
    await rivalEvent(state, { events: [up('cm1', 'changming', 1)], visits: [] });
    assert.equal(state.talent, 100, '前提：choiceEvent 收了邊界');
    assert.deepEqual([state.relGave.changming, state.relGot.changming], [{}, {}], '收回邊界的那一段不該進帳');
  });

  test('同一家兩格的帳累加；別家的帳不動', async () => {
    const state = await stateOf({ lead: 99 });
    const pools = { events: [paid('cm1', 'changming', { trust: -4, compute: 3 }, { lvl: 1 }),
      paid('cm2', 'changming', { trust: -4, compute: 3 }, { lvl: 2 })], visits: [] };
    assert.deepEqual(await quarters(state, pools, 4), ['cm1', '-', '-', 'cm2'], '前提：長明兩格隔兩季各演一次');
    assert.deepEqual([state.relGave.changming, state.relGot.changming], [{ trust: -8 }, { compute: 6 }], '長明兩格的帳應該累加');
    for (const key of ['helion', 'aurelian', 'covenant']) {
      assert.deepEqual([state.relGave[key], state.relGot[key]], [{}, {}], key);
    }
  });
});

describe('驅動器不抽亂數', () => {
  test('沒有任何一格夠格的季，跑完之後下一個 rand() 跟沒跑過一樣', async () => {
    const state = await stateOf({ lead: 10, relCd: { helion: 2, changming: 0, aurelian: 1, covenant: 0 } });
    alive(state, 'covenant', false);
    const pools = { events: KEYS.map((key) => up(key + '1', key, 1)),
      visits: KEYS.map((key) => visit(key + '_v1', key, 1)) };
    seedRng(7);
    const want = [rand(), rand()];
    seedRng(7);
    await rivalEvent(state, pools);
    await rivalEvent(state);
    const got = [rand(), rand()];
    unseedRng();
    assert.equal(state.ledger.length, 0, '前提：這兩季什麼都沒演');
    assert.deepEqual(state.relCd, { helion: 0, changming: 0, aurelian: 0, covenant: 0 }, '前提：冷卻真的有在走');
    assert.deepEqual(got, want, '驅動器沒演格的兩季抽了亂數：跑完之後的下兩顆跟沒跑過不一樣');
  });
});

describe('硬規則（掃原始碼）', () => {
  const code = (f) => classify(fs.readFileSync(path.join(SRC_DIR, f), 'utf8')).code;
  const LVALUE = String.raw`\bstate\.rel\b(?:\[[^\]]*\]|\.[A-Za-z_$][\w$]*)?`;

  test('全 src/ 寫 state.rel 的只有 rivals.mjs 一處', () => {
    const write = new RegExp(String.raw`(?:\+\+|--)\s*` + LVALUE + '|' + LVALUE + String.raw`\s*(?:[-+*\/]?=(?!=)|\+\+|--)`, 'g');
    const hits = srcFiles().flatMap((f) => (code(f).match(write) || []).map(() => f));
    assert.deepEqual(hits, ['rivals.mjs']);
  });

  /* 對手的內容檔是 events/ 底下檔名以 rival- 開頭的全部：組裝檔與四家的檔，共五個 */
  test('對手的內容檔不碰共管進度，也不直接寫 agg（一律走 pushAgg）', () => {
    const files = srcFiles().filter((f) => f.startsWith('events/rival-'));
    assert.equal(files.length, 5, '掃到的對手內容檔：' + files.join('、'));
    for (const f of files) {
      const src = code(f);
      assert.doesNotMatch(src, /\baccord\b/, f + ' 碰到了共管進度');
      assert.doesNotMatch(src, /\.agg\s*(?:[-+*\/]?=(?!=)|\+\+|--)/, f + ' 直接寫了 agg');
    }
  });
});
