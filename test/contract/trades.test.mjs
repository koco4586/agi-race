import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { enableAuto, makeState, SRC_DIR } from '../helpers.mjs';

/*
 * 四家對手的交易：升級格三格與拜訪格兩格，一家十五項、四家六十項（events/rival-*.mjs）。
 *
 *   你這一側   每一項的 fx 跑在同一個探針狀態上，玩家欄位的差等於下面那張表：對齊與能力的加法先乘 gainDecay(現值)
 *              （探針沒扣過對齊效率）；長明那幾項你付的是對齊效率，不在這張表上（align-eff.test.mjs 的 AE3）；
 *              錢是基準幣值（不經 repriceRun）。
 *   對手那一側 只有跟你交易的那一家動：agg 經 core/agg.mjs 的 pushAgg、care 經只收加法的 pushCare；Antecessor 的能力往你的上一代
 *              （你的能力減 11）靠；Signatory 第三級答應送安全研究鏈的下一格（state.safetyGift，checkSafetyChain 那一次不看點數）。
 *   長明魯莽版 state.reckless 是 true 的局，第二、三級與第一次拜訪換另一組（付人、不付對齊；它跑更快、不更在乎安全）。
 *   形狀       六十項都有 hint、mark 是空陣列（不推側寫）、沒有 cost；第三級第一項的 hint 是綠字「你跟 <短名> 結盟了」接灰字。
 *   結算句     只印你這一側量到的帳（不提對手）；Signatory「只寫叫停的那一條」對齊頁之前也有字（tail）。
 *
 * checkSafetyChain 會畫一頁，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { gainDecay } = await import('../../src/derive.mjs');
const { AGG_MAX, CARE_MAX, pushAgg, pushCare } = await import('../../src/core/agg.mjs');
const { checkSafetyChain } = await import('../../src/safety.mjs');
const { C, displayWidth, strip } = await import('../../src/core/util.mjs');

const CELLS = [...RIVAL_EVENTS, ...RIVAL_VISITS];
const cell = (id) => CELLS.find((one) => one.id === id);
const SHORT = Object.assign(Object.create(null), { helion: 'Heliacal', aurelian: 'Antecessor', covenant: 'Signatory', changming: '長明' });

/* 你這一側：格 → 三項各自的宣告（數字是面額；對齊與能力照 gainDecay） */
const MINE = Object.assign(Object.create(null), {
  hel_l1: [{ trust: -4, money: 45, compute: 3 }, { trust: -2, money: 20, compute: 1 }, {}],
  hel_l2: [{ trust: -9, compute: 14, money: 60 }, { trust: -4, compute: 7, money: 30 }, {}],
  hel_l3: [{ trust: -14, compute: 26, money: 180 }, { trust: -5, compute: 11, money: 90 }, {}],
  hel_visit1: [{ trust: -5, compute: 8, money: 40 }, { trust: -2, compute: 8, money: 20 }, {}],
  hel_visit2: [{ trust: -3, compute: 5, money: 25 }, { trust: -1, compute: 2, money: 12 }, {}],
  aur_l1: [{ board: -2, align: 1.5, mood: 3 }, { board: -1, align: 0.7, mood: 1 }, {}],
  aur_l2: [{ trust: 4, board: -7, align: 4 }, { trust: 2, board: -3, align: 2 }, {}],
  aur_l3: [{ trust: 7, board: -12, align: 7, mood: 9 }, {}, {}],
  aur_visit1: [{ board: -4, trust: 2, align: 2, cap: 1 }, { board: -2, trust: 1, align: 1, cap: 0.5 }, {}],
  aur_visit2: [{ board: -3, trust: 1, align: 1.5 }, { board: -1, align: 0.7 }, {}],
  cov_l1: [{ board: -2, align: 1, trust: 2 }, { board: -1, align: 0.5 }, {}],
  cov_l2: [{ talent: -6, board: -3, align: 3, debt: -8 }, { talent: -3, align: 1, debt: -3 }, {}],
  cov_l3: [{ talent: -10, board: -6, align: 6 }, { align: 2 }, {}],
  cov_visit1: [{ talent: -3, debt: -10, align: 1.5 }, { talent: -2, debt: -5, align: 0.7 }, {}],
  cov_visit2: [{ talent: -2, debt: -6, align: 1 }, { debt: -3 }, {}],
  cm_l1: [{ mood: -2 }, { mood: -1 }, {}],
  cm_l2: [{ debt: 8, cap: 4, compute: 10 }, { debt: 4, cap: 2, compute: 5 }, {}],
  cm_l3: [{ debt: 14, money: 260, compute: 18 }, {}, {}],
  cm_visit1: [{ cap: 2, compute: 8 }, { cap: 1, compute: 4 }, {}],
  cm_visit2: [{ cap: 1, compute: 4 }, { compute: 2 }, {}],
});
/* 長明魯莽版：只有這五項跟一般版不同 */
const RASH = Object.assign(Object.create(null), {
  'cm_l2:0': [{ talent: -4, debt: 8, cap: 4, compute: 10 }, { agg: 0.06 }],
  'cm_l2:1': [{ debt: 4, cap: 2, compute: 5 }, { agg: 0.03 }],
  'cm_l3:0': [{ talent: -6, debt: 14, cap: 6, compute: 18 }, { agg: 0.10 }],
  'cm_visit1:0': [{ compute: 8 }, {}],
  'cm_visit1:1': [{ compute: 4 }, {}],
});
/* 對手那一側（一般版）：格:項 → 那一家 agg／care 加多少；不在表上的項，四家一欄都不動 */
const THEIRS = Object.assign(Object.create(null), {
  'hel_l2:0': ['helion', { agg: 0.06 }], 'hel_l2:1': ['helion', { agg: 0.03 }],
  'hel_l3:0': ['helion', { agg: -0.18, care: 0.30 }], 'hel_l3:1': ['helion', { agg: 0.08 }], 'hel_l3:2': ['helion', { agg: 0.12 }],
  'cov_l2:0': ['covenant', { agg: 0.05 }], 'cov_l3:0': ['covenant', { agg: 0.07 }],
  'cm_l2:0': ['changming', { care: 0.25 }], 'cm_l2:1': ['changming', { care: 0.12 }], 'cm_l3:0': ['changming', { care: 0.45 }],
});
/* Antecessor 的能力往你的上一代靠多少（補上差距的比例）；osOpen 加幾點 */
const PULL = Object.assign(Object.create(null), { 'aur_l2:0': [0.4, 2], 'aur_l2:1': [0.2, 1], 'aur_l3:0': [1, 0] });
const FIELDS = ['money', 'compute', 'cap', 'align', 'talent', 'trust', 'mood', 'board', 'debt'];
const UNTOUCHED = ['sins', 'coverups', 'reg', 'accord', 'incidents', 'pact', 'united'];

const probe = async (over = {}) => {
  const state = await makeState({ cap: 40, alignSeen: true, ...over });
  /* care 不放 1：乘法與加法在 1 那一點分不出來 */
  for (const rival of state.rivals) { rival.agg = 1.0; rival.care = 0.8; rival.cap = 20; }
  return state;
};
const snap = (state) => JSON.parse(JSON.stringify({ ...Object.fromEntries(FIELDS.concat(UNTOUCHED, ['osOpen', 'safetyTech']).map((k) => [k, state[k]])),
  rel: state.rel, rivals: state.rivals.map((r) => ({ key: r.key, agg: r.agg, care: r.care, cap: r.cap, align: r.align })) }));
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-9, what + '：' + got + '，應該是 ' + want);
/* 一個宣告在 before 那一刻應該讓那一欄動多少 */
const want = (before, key, spec) => {
  if (typeof spec === 'object') return spec.add;
  return key === 'align' || key === 'cap' ? spec * gainDecay(before[key]) : spec;
};
function checkMine(before, state, decl, what) {
  for (const key of FIELDS) {
    const spec = decl[key];
    near(state[key] - before[key], spec === undefined ? 0 : want(before, key, spec), what + ' 的 ' + key);
  }
}
function checkTheirs(before, state, rule, what) {
  for (const [i, rival] of state.rivals.entries()) {
    const was = before.rivals[i];
    const hit = rule && rule[0] === rival.key ? rule[1] : {};
    near(rival.agg - was.agg, hit.agg || 0, what + ' 的 ' + rival.key + ' agg');
    near(rival.care - was.care, hit.care || 0, what + ' 的 ' + rival.key + ' care');
  }
}
async function runOne(id, k, over) {
  const state = await probe(over);
  const before = snap(state);
  const line = cell(id).opts[k].fx(state);
  return { state, before, line };
}
const famOf = (id) => ({ hel: 'helion', aur: 'aurelian', cov: 'covenant', cm: 'changming' })[id.split('_')[0]];

describe('交易的形狀：六十項', () => {
  test('都有 hint、mark 是空陣列、沒有 cost；第三級第一項是結盟字，96 欄放得下', () => {
    assert.equal(CELLS.length, 20);
    const bad = [];
    for (const one of CELLS) {
      assert.equal(one.opts.length, 3, one.id + ' 的選項');
      one.opts.forEach((opt, k) => {
        const where = one.id + ' 第 ' + (k + 1) + ' 項';
        if (typeof opt.hint !== 'string' || !strip(opt.hint).trim()) bad.push(where + '：沒有 hint');
        else if (displayWidth(strip(opt.hint)) > 63) bad.push(where + '：hint ' + displayWidth(strip(opt.hint)) + ' 欄');
        if (!Array.isArray(opt.mark) || opt.mark.length) bad.push(where + '：mark 不是空陣列');
        if (opt.cost !== undefined) bad.push(where + '：有 cost');
        const ally = one.lvl === 3 && one.accept === k;
        const green = C.Grn + '你跟' + (SHORT[one.co] === '長明' ? '長明' : ' ' + SHORT[one.co] + ' ') + '結盟了' + C.reset + C.gray;
        if (ally && !(opt.hint || '').startsWith(green)) bad.push(where + '：結盟那一項的 hint 不是綠字「你跟 ' + SHORT[one.co] + ' 結盟了」接灰字');
        if (ally && /只能/.test(opt.hint || '')) bad.push(where + '：結盟字寫了「只能」（同一場可以跟好幾家結盟）');
        if (!ally && (opt.hint || '').includes('結盟了')) bad.push(where + '：不是結盟那一項卻寫「結盟了」');
      });
    }
    assert.deepEqual(bad, []);
  });
});

describe('你這一側的差', () => {
  for (const [name, pre] of [['Heliacal', 'hel_'], ['Antecessor', 'aur_'], ['Signatory', 'cov_'], ['長明（一般版）', 'cm_']]) {
    test(name + '：十五項每一欄的差等於表', async () => {
      for (const id of Object.keys(MINE).filter((one) => one.startsWith(pre))) {
        for (let k = 0; k < 3; k++) {
          const { state, before } = await runOne(id, k);
          checkMine(before, state, MINE[id][k], id + ' 第 ' + (k + 1) + ' 項');
        }
      }
    });
  }
  test('長明魯莽版：第二、三級與第一次拜訪付人不付對齊、它跑快一點、不更在乎安全；其餘項跟一般版相同', async () => {
    for (const id of ['cm_l1', 'cm_l2', 'cm_l3', 'cm_visit1', 'cm_visit2']) {
      for (let k = 0; k < 3; k++) {
        const { state, before } = await runOne(id, k, { reckless: true });
        const rash = RASH[id + ':' + k];
        checkMine(before, state, rash ? rash[0] : MINE[id][k], id + ' 第 ' + (k + 1) + ' 項（魯莽版）');
        if (rash) checkTheirs(before, state, ['changming', rash[1]], id + ' 第 ' + (k + 1) + ' 項（魯莽版）');
      }
    }
  });
});

describe('對手那一側', () => {
  test('只有跟你交易的那一家動，agg／care 加的量等於表；其餘項四家一欄都不動', async () => {
    for (const one of CELLS) {
      for (let k = 0; k < 3; k++) {
        const { state, before } = await runOne(one.id, k);
        checkTheirs(before, state, THEIRS[one.id + ':' + k], one.id + ' 第 ' + (k + 1) + ' 項');
        state.rivals.forEach((rival, i) => {
          if (rival.key !== 'aurelian' || !PULL[one.id + ':' + k]) near(rival.cap - before.rivals[i].cap, 0, one.id + ' 的 ' + rival.key + ' 能力');
          near(rival.align - before.rivals[i].align, 0, one.id + ' 的 ' + rival.key + ' 對齊');
        });
      }
    }
  });
  test('pushCare 照加法推高，推過 CARE_MAX 就停住，已在上界之上的不拉回', () => {
    /* 起點不同、加的量相同：加法；推過上界停在上界；已經在上界之上的不拉回 */
    for (const [from, add, to] of [[0.6, 0.45, 1.05], [1.2, 0.45, 1.65], [2.9, 0.45, CARE_MAX], [CARE_MAX + 0.4, 0.45, CARE_MAX + 0.4]]) {
      const rival = { care: from };
      pushCare(rival, add);
      near(rival.care, to, 'care ' + from + ' 加 ' + add);
    }
  });
  test('pushAgg 推高已在 AGG_MAX 之上的一家，不把它拉回上界', () => {
    const high = { agg: AGG_MAX + 0.1 };
    pushAgg(high, 0.08);
    near(high.agg, AGG_MAX + 0.1, 'agg 已在上界之上');
  });
  test('Antecessor 的能力往你的上一代靠：第二級 0.4／0.2、第三級答應追平；已經在上一代以上不動', async () => {
    for (const [key, [pull, os]] of Object.entries(PULL)) {
      const [id, k] = key.split(':');
      for (const at of [20, 35]) {
        const state = await probe();
        state.rivals.find((r) => r.key === 'aurelian').cap = at;
        const before = snap(state);
        const gen = Math.max(1, state.cap - 11);
        cell(id).opts[Number(k)].fx(state);
        const rival = state.rivals.find((r) => r.key === 'aurelian');
        near(rival.cap - at, Math.max(0, gen - at) * pull, key + '（它在 ' + at + '）');
        near(state.osOpen - before.osOpen, os, key + ' 的 osOpen');
      }
    }
  });
});

describe('Signatory 第三級送的那一格', () => {
  test('跟 Signatory 的第三級交易，只有答應那一項記 safetyGift', async () => {
    const yes = await runOne('cov_l3', 0);
    assert.equal(yes.state.safetyGift, true);
    for (const k of [1, 2]) assert.notEqual((await runOne('cov_l3', k)).state.safetyGift, true, 'cov_l3 第 ' + (k + 1) + ' 項');
  });
  test('checkSafetyChain 碰到 safetyGift 不看點數演下一頁，用過一次就清掉旗標', async () => {
    const state = await probe({ safetyTech: 3, alignInvest: 0, marks: {} });
    await checkSafetyChain(state);
    assert.equal(state.safetyTech, 3, '點數不夠、沒有旗標：不動');
    state.safetyGift = true;
    await checkSafetyChain(state);
    assert.equal(state.safetyTech, 4);
    assert.equal(state.safetyGift, false);
    await checkSafetyChain(state);
    assert.equal(state.safetyTech, 4, '旗標只用一次');
  });
  test('安全研究鏈六頁都演過之後，safetyGift 不再往前、旗標照樣清掉', async () => {
    const top = await probe({ safetyTech: 6, safetyGift: true });
    await checkSafetyChain(top);
    assert.equal(top.safetyTech, 6);
    assert.equal(top.safetyGift, false);
  });
  test('loop.mjs 在同一季對手事件之後叫它', () => {
    const src = fs.readFileSync(path.join(SRC_DIR, 'loop.mjs'), 'utf8').split('\n').map((line) => line.trim());
    const at = src.indexOf('await rivalEvent(state);');
    assert.ok(at >= 0);
    assert.ok(src[at + 1].startsWith('if (state.safetyGift) await checkSafetyChain(state);'), '對手事件下一行：' + src[at + 1]);
  });
});

describe('結算句與不碰的欄位', () => {
  test('結算句只印你這一側的帳、不提對手；「只寫叫停的那一條」對齊頁之前也有字', async () => {
    const names = Object.values(SHORT);
    for (const one of CELLS) {
      for (let k = 0; k < 3; k++) {
        const { line } = await runOne(one.id, k);
        const said = String(line || '');
        assert.ok(!names.some((n) => said.includes(n)), one.id + ' 第 ' + (k + 1) + ' 項的結算句提到對手：' + said);
      }
    }
    const before = await runOne('cov_l3', 1, { alignSeen: false });
    assert.ok(strip(String(before.line || '')).trim().length > 0, '對齊頁之前結算句是空的');
    const after = await runOne('cov_l3', 1);
    assert.ok(String(after.line).startsWith('對齊 +'), '對齊頁之後先印對齊：' + after.line);
  });
  test('六十項跑完：爭議決策、未爆彈、監管、共管、事故、公約與關係等級一欄都不動', async () => {
    for (const one of CELLS) {
      for (let k = 0; k < 3; k++) {
        const { state, before } = await runOne(one.id, k);
        for (const key of UNTOUCHED) assert.deepEqual(state[key], before[key], one.id + ' 第 ' + (k + 1) + ' 項的 ' + key);
        assert.deepEqual(state.rel, before.rel, one.id + ' 第 ' + (k + 1) + ' 項的 rel');
        assert.equal(famOf(one.id), one.co);
      }
    }
  });
});
