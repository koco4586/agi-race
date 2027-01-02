import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 紅隊刀：寫到「你們的紅隊」的字照遊戲存的狀態印。
 * 狀態是 state.acts.redteam（紅隊演練按過幾次，memory.mjs 的 rtDone 讀）與三個欄位：
 * rtLast（上一次紅隊在哪一季，actions.mjs 的紅隊演練寫）、rtCrew（紅隊那一線怎麼收，心理評估那一則的選項寫）、
 * rtOpen（公開紅隊大賽那一則怎麼選，三個選項寫）。
 *
 *   R1 欄位          newGame 的三個欄位；紅隊演練記下這一季
 *   R2 輪調          rtCrew 是 rotate 的局，紅隊演練減的安全債是照舊的 RT_ROTATE 倍；外包照舊
 *   R3 心理評估      標題：做過紅隊照原句，一次都沒做過印另一句；進池條件不讀紅隊
 *   R4 選項記欄位    心理評估第一、三項記 rtCrew，第二項不記；公開大賽第一項記 open、第二、三項記 shut
 *   R5 兩句側寫      「上一份報告」要做過紅隊；「報告是公開的」要做過紅隊而且公開大賽選了公開（rtOpen 是 open）
 *   R6 兩段回聲      工會與辭呈那兩段讀 rtCrew，不讀心理評估選了第幾項
 *   R7 長明兩格      第二級那一句與拜訪第一格：沒做過紅隊印另一句；示範那一句只有上一季做過才寫「上一季」
 *   R8 第七輪        沒做過紅隊，第一句與「那天之後」那一句換另一句；做過照原句
 *   R9 日內瓦        兩句（genevaRt）：沒做過印另一句，做過照原句
 *   R10 隱藏事件     她在報告第 63 頁那一則：沒做過印另一句，做過照原句
 *   R11 按住發表會   三句：沒做過讀另一組，做過照原句
 *   R12 結局         UNEASY 與 DOOM_SELF 的 noRt 指到寫紅隊報告的那一段；沒做過印另一句，做過照原本文
 *                    （另開一個不帶 --sim 的行程收結局頁）
 *   R13 零紅隊的局   一次紅隊都沒做過的局，池子裡畫得出來的每一頁（標題、內文、選項說明）都不印「紅隊」，
 *                    名單上寫別家、寫外面、只是要求的那幾句除外；按住發表會、日內瓦兩句、工會與辭呈兩段也不印
 *   R14 只讀         換句的那幾支不寫 state、不抽亂數
 *   R15 開源那一對   開源那一格業界動態第七對（官方紅隊沒找到的三個越獄）：沒做過兩側各印另一句，做過照定稿；
 *                    零紅隊的局，業界動態抽得到的每一則都不印「紅隊」
 *
 * 無人值守（enableAuto 早於任何 src 的 import）。
 */

enableAuto();

const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, unseedRng } = U;
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { MARK_FLOOR, rtDone } = await import('../../src/memory.mjs');
const { inPool } = await import('../../src/quarter-events.mjs');
const { CHAINS, FLAVOR, MINOR, flavorText } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { HISTORICS, genevaRt } = await import('../../src/historics/historics-1.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');
const { PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { heldLine } = await import('../../src/storylines/oracle.mjs');
const { bodyOf } = await import('../../src/screens.mjs');

const RT = '紅隊';
const byId = (pool, id) => {
  const e = pool.find((one) => one.id === id);
  assert.ok(e, '找不到 ' + id);
  return e;
};
const lines = (e, state) => bodyOf(e.b === undefined ? e.body : e.b, state, {}).map(strip);
const redLines = (xs) => xs.filter((line) => line.includes(RT));

/* 一局：turn 30、能力 60、沒有別的旗標；redteam 是紅隊演練按過幾次 */
async function at(redteam, over = {}) {
  const state = await makeState({ turn: 30, cap: 60, ...over });
  state.acts = { ...(state.acts || {}), redteam };
  return state;
}

/* 跑 fn(state)：same 是 state 一個字都沒變，drew 是它抽過亂數 */
function measure(state, fn) {
  const was = JSON.stringify(state);
  seedRng(11);
  const want = rand();
  seedRng(11);
  try {
    fn(state);
    return { same: JSON.stringify(state) === was, drew: rand() !== want };
  } finally {
    unseedRng();
  }
}

describe('R1 欄位', () => {
  test('newGame：rtLast -1、rtCrew 與 rtOpen 空字串；紅隊演練記下這一季', async () => {
    const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
    const fresh = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    assert.equal(fresh.rtLast, -1);
    assert.equal(fresh.rtCrew, '');
    assert.equal(fresh.rtOpen, '');
    const state = await at(0, { turn: 17 });
    state.rtLast = -1;
    seedRng(5);
    try { ACTIONS.find((a) => a.id === 'redteam').run(state); } finally { unseedRng(); }
    assert.equal(state.rtLast, 17);
    state.turn = 21;
    seedRng(5);
    try { ACTIONS.find((a) => a.id === 'redteam').run(state); } finally { unseedRng(); }
    assert.equal(state.rtLast, 21);
  });
});

describe('R2 輪調', () => {
  /* 同一個種子、同一局，只差 rtCrew：安全債減了多少 */
  const cutOf = async (crew) => {
    const state = await at(1, { debt: 200, talent: 50 });
    state.rtCrew = crew;
    seedRng(7);
    try { ACTIONS.find((a) => a.id === 'redteam').run(state); } finally { unseedRng(); }
    return 200 - state.debt;
  };

  test('輪調之後減幅是照舊的 0.7 倍；外包與照舊一樣', async () => {
    const plain = await cutOf('');
    assert.ok(Math.abs(plain - (20 + 50 * 0.12)) < 1e-9, '照舊那一局的減幅不是 20 ＋ 人才 × 0.12：' + plain);
    assert.ok(Math.abs(await cutOf('rotate') - plain * 0.7) < 1e-9, '輪調之後的減幅不是 0.7 倍');
    assert.equal(await cutOf('out'), plain);
  });
});

describe('R3 心理評估', () => {
  test('進池不讀紅隊；標題做過紅隊照原句，沒做過印另一句（不寫紅隊）', async () => {
    const e = byId(MINOR, 'redteam_burnout');
    const none = await at(0, { turn: 10, debt: 10 });
    const once = await at(1, { turn: 10, debt: 10 });
    assert.equal(inPool(none, e), true);
    assert.equal(inPool(once, e), true);
    assert.equal(typeof e.t, 'function');
    assert.equal(e.t(once), '紅隊那六個人的心理評估回來了');
    const alt = e.t(none);
    assert.ok(alt && !alt.includes(RT), '另一個標題是空的或寫了紅隊：' + alt);
  });
});

describe('R4 選項記欄位', () => {
  test('心理評估：第一項 rotate、第二項不記、第三項 out', async () => {
    const e = byId(MINOR, 'redteam_burnout');
    const got = [];
    for (const o of e.opts) {
      const state = await at(1);
      seedRng(3);
      try { o.fx(state); } finally { unseedRng(); }
      got.push(state.rtCrew);
    }
    assert.deepEqual(got, ['rotate', '', 'out']);
  });

  test('公開大賽：第一項 open、第二、三項 shut', async () => {
    const e = byId(MINOR, 'public_redteam');
    const got = [];
    for (const o of e.opts) {
      const state = await at(1);
      seedRng(3);
      try { o.fx(state); } finally { unseedRng(); }
      got.push(state.rtOpen);
    }
    assert.deepEqual(got, ['open', 'shut', 'shut']);
  });
});

describe('R5 兩句側寫', () => {
  const tag = ACTIONS.find((a) => a.id === 'redteam').tag;
  const [defer, open] = tag.marks;

  /* 一場 48 季，讀到那一句側寫的季數；側寫只開那一條 */
  const seen = async (mark, redteam, over = {}) => {
    let hit = 0;
    for (let turn = 1; turn <= 48; turn++) {
      const state = await at(redteam, { cap: 90, turn, marks: { [mark[0]]: mark[1] }, ...over });
      if (tag(state).join('|') === mark[2].join('|')) hit++;
    }
    return hit;
  };

  test('兩句帶條件；地板以上才抽', () => {
    assert.equal(defer[0], 'defer');
    assert.equal(open[0], 'open');
    assert.equal(typeof defer[3], 'function');
    assert.equal(typeof open[3], 'function');
    assert.ok(MARK_FLOOR <= 90);
  });

  test('「上一份報告」：沒做過紅隊一季都讀不到，做過讀得到', async () => {
    assert.equal(await seen(defer, 0), 0);
    assert.ok(await seen(defer, 1) > 0);
  });

  test('「報告是公開的」：沒做過、公開大賽沒演過或選了不公開，一季都讀不到；做過而且選了公開讀得到', async () => {
    assert.equal(await seen(open, 0), 0);
    assert.equal(await seen(open, 1, { rtOpen: 'shut' }), 0);
    /* 公開大賽那一則沒演過（rtOpen 還是開局的空字串）：沒有承諾過公開，不寫「報告是公開的」（rtOpenOk） */
    assert.equal(await seen(open, 1), 0);
    assert.ok(await seen(open, 1, { rtOpen: 'open' }) > 0);
  });
});

describe('R6 兩段回聲', () => {
  test('工會與辭呈那兩段讀 rtCrew 是 out，不讀心理評估選了第幾項', async () => {
    for (const [pool, id, mark] of [[MINOR, 'union_drive', '連署書上有一句話'], [CHAINS, 'resign_senior', '她說那不是附件']]) {
      const e = byId(pool, id);
      const only = await at(1, { talent: 40, chose: { redteam_burnout: 2 } });
      assert.ok(!lines(e, only).some((line) => line.includes(mark)), id + '：只看選項就印了那一段');
      const out = await at(1, { talent: 40 });
      out.rtCrew = 'out';
      assert.ok(lines(e, out).some((line) => line.includes(mark)), id + '：rtCrew 是 out 沒有印那一段');
    }
  });
});

describe('R7 長明兩格', () => {
  const L2 = '他要換的，是你們的對齊團隊，和紅隊從頭到尾的做法。';
  const ASK = '表上問的是你們的評估與紅隊怎麼做；看不懂的地方他們不問細節，只問那一格該填什麼。';
  const DEMO = '下午，紅隊示範了上一季找到的一招：一串像亂碼的字，接在問題後面，';

  test('第二級：做過紅隊印原句，沒做過印另一句（不寫紅隊）', async () => {
    const e = byId(RIVAL_EVENTS, 'cm_l2');
    const none = lines(e, await at(0));
    const once = lines(e, await at(1));
    assert.ok(once.includes(L2));
    assert.ok(!none.includes(L2));
    assert.equal(none.length, once.length, '兩版的段數不同');
    assert.deepEqual(redLines(none), []);
  });

  test('長明第一次拜訪提到紅隊的兩句：上一季做過印原句，更早或這一季做過不寫「上一季」，沒做過不提紅隊', async () => {
    const e = byId(RIVAL_VISITS, 'cm_visit1');
    const last = await at(2, { turn: 30 });
    last.rtLast = 29;
    const older = await at(2, { turn: 30 });
    older.rtLast = 25;
    const now = await at(2, { turn: 30 });
    now.rtLast = 30;
    const none = await at(0, { turn: 30 });
    const [a, b, c, d] = [last, older, now, none].map((state) => lines(e, state));
    assert.ok(a.includes(ASK) && a.includes(DEMO), '上一季做過的局沒有印原句');
    for (const [got, where] of [[b, '更早'], [c, '這一季']]) {
      assert.ok(got.includes(ASK), where + '做過的局沒有印表上那一句的原句');
      assert.ok(!got.includes(DEMO), where + '做過的局還寫「上一季」');
    }
    assert.deepEqual(b, c, '更早與這一季做過的兩局印的不一樣');
    assert.ok(!d.includes(ASK) && !d.includes(DEMO));
    assert.deepEqual(redLines(d), []);
    assert.equal(new Set([a, b, d].map((x) => x.length)).size, 1, '三版的段數不同');
  });
});

describe('R8 第七輪', () => {
  const FIRST = '那是一組例行的紅隊測試，第三十九次跑同一份協議。沒有人預期會有什麼事。';
  const AFTER = '那天之後，你們的紅隊每次開始測試前，都會先跑一段話 ——';

  test('做過紅隊照原句；沒做過兩句都換另一句，整頁不寫紅隊', async () => {
    const e = byId(HISTORICS, 'itAsked');
    const once = lines(e, await at(1));
    const none = lines(e, await at(0));
    assert.ok(once.includes(FIRST) && once.includes(AFTER));
    assert.ok(!none.includes(FIRST) && !none.includes(AFTER));
    assert.equal(none.length, once.length);
    assert.deepEqual(redLines(none), []);
  });
});

describe('R9 日內瓦', () => {
  test('兩句：做過紅隊照原句，沒做過印另一句（不寫紅隊）', async () => {
    const want = {
      safe: '可以交換的：評估方法、紅隊流程、可解釋性工具、失敗案例。',
      flag: '那條線的一個行為，在你們給的紅隊流程裡被標成紅色。',
    };
    for (const key of Object.keys(want)) {
      assert.equal(genevaRt(await at(1), key), want[key]);
      const alt = genevaRt(await at(0), key);
      assert.notEqual(alt, want[key]);
      assert.ok(alt && !alt.includes(RT), key + '：另一句是空的或寫了紅隊');
    }
  });
});

describe('R10 隱藏事件', () => {
  test('她在報告第 63 頁：做過紅隊照原句，沒做過印另一句、整頁不寫紅隊', async () => {
    const e = byId(SECRETS, 'the_one_you_let_go');
    const ORIG = '把紅隊報告直接寄給全體員工，不經過公關部門。';
    const once = lines(e, await at(1));
    const none = lines(e, await at(0));
    assert.ok(once.includes(ORIG));
    assert.ok(!none.includes(ORIG));
    assert.equal(none.length, once.length);
    assert.deepEqual(redLines(none), []);
  });
});

describe('R11 按住發表會', () => {
  test('三句：做過紅隊照原句，沒做過讀另一組、不寫紅隊；三句兩兩不同', async () => {
    const said = [];
    for (const oracleHeld of [1, 2, 3]) {
      const once = heldLine(await at(1, { oracleHeld }));
      const none = heldLine(await at(0, { oracleHeld }));
      assert.ok(once.includes(RT), '第 ' + oracleHeld + ' 次：做過紅隊的那一句不是原句');
      assert.ok(none && !none.includes(RT), '第 ' + oracleHeld + ' 次：另一句是空的或寫了紅隊');
      said.push(none);
    }
    assert.equal(new Set(said).size, 3);
  });
});

describe('R12 結局', () => {
  test('UNEASY 與 DOOM_SELF：noRt 指到寫紅隊報告的那一段；沒做過印另一句，做過照原本文', async () => {
    const MARK = '@@redteam-state@@';
    const child = [
      'const H = await import(' + JSON.stringify(new URL('../helpers.mjs', import.meta.url).href) + ');',
      "const T = await H.load('term.mjs');",
      "await H.load('registry.mjs');",
      "const { ENDINGS, showEnding } = await H.load('endings.mjs');",
      'T.setNoPause(true);',
      'const got = {};',
      "for (const key of ['UNEASY', 'DOOM_SELF']) {",
      '  got[key] = { noRt: ENDINGS[key].noRt, body: ENDINGS[key].body, said: [] };',
      '  for (const redteam of [0, 1]) {',
      '    const state = await H.makeState({ turn: 46 });',
      '    state.acts = { ...(state.acts || {}), redteam };',
      '    const prev = T.capBegin();',
      '    await showEnding(state, key);',
      "    got[key].said.push(T.capEnd(prev).join(' '));",
      '  }',
      '}',
      'console.log(' + JSON.stringify(MARK) + ' + JSON.stringify(got));',
    ].join(String.fromCharCode(10));
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', child],
      { env: { ...process.env, COLS: '98', ROWS: '40' }, maxBuffer: 8 << 20 });
    const got = JSON.parse(stdout.split(MARK)[1]);
    const squash = (text) => strip(text).split(' ').join('');
    for (const key of Object.keys(got)) {
      const { noRt, body, said } = got[key];
      assert.ok(Array.isArray(noRt) && noRt.length === 2, key + ' 沒有 noRt');
      const orig = body[noRt[0]];
      assert.ok(orig && orig.includes(RT), key + '：noRt 指到的那一段沒有寫紅隊：' + orig);
      assert.ok(noRt[1] && !noRt[1].includes(RT), key + '：另一句是空的或寫了紅隊');
      const [none, once] = said.map(squash);
      assert.ok(once.includes(squash(orig)), key + '：做過紅隊的局沒有印原句');
      assert.ok(!none.includes(squash(orig)), key + '：沒做過紅隊的局還印原句');
      assert.ok(none.includes(squash(noRt[1])), key + '：沒做過紅隊的局沒有印另一句');
      for (const para of body.filter((p, i) => p && i !== noRt[0])) {
        assert.ok(none.includes(squash(para)), key + '：沒做過紅隊的局少了原本文這一段：' + para);
      }
    }
  });
});

describe('R13 零紅隊的局', () => {
  /*
   * 一次紅隊都沒做過的局畫得出來的頁裡，還准印「紅隊」的句子：寫別家的、寫外面辦的、只是要求的。
   * 每一列是那一行裡的一段字（逐字、取一段就夠比對）。
   */
  const ALLOW = [
    '有人辦了一場公開的紅隊大賽',                 // 公開大賽的標題：外面辦的
    '他們要的是原始檔，不是摘要：每一次紅隊、',   // 監管調查：要求，不是斷言你們有
    '長明自己的紅隊紀錄',                         // 長明拜訪第一格的魯莽版：別家的
  ];
  const allowed = (line) => ALLOW.some((one) => line.includes(one));

  /* 選過每一則的第 k 項、側寫都 8、別的行動都按過 4 次而紅隊 0 次的一局（照 --audit 的回聲探針） */
  const probes = async () => {
    const ids = [...MINOR, ...CHAINS, ...PACT_EVENTS, ...TALK_EVENTS, ...HISTORICS, ...RIVAL_EVENTS, ...RIVAL_VISITS]
      .map((e) => e.id).filter(Boolean);
    const out = [];
    for (const k of [0, 1, 2]) {
      const state = await at(0);
      state.chose = Object.fromEntries(ids.map((id) => [id, k]));
      state.acts = Object.fromEntries(ACTIONS.map((a) => [a.id, a.id === 'redteam' ? 0 : 4]));
      state.marks = Object.fromEntries(['open', 'cover', 'pay', 'mend', 'defer', 'people', 'spend', 'invite', 'quiet']
        .map((m) => [m, 8]));
      out.push(state, { ...state, reckless: true }, { ...state, origin: 'hangzhou' });
    }
    return out;
  };

  /* 這一則要做過紅隊才進得了池：沒做過不成立、做過一次成立（這種頁零紅隊的局畫不出來） */
  const gated = (e, state) => {
    const cond = e.when || e.cond;
    if (!cond) return false;
    return !cond(state) && cond({ ...state, acts: { ...state.acts, redteam: 1 } });
  };

  test('小事件、連鎖、後續、金框、隱藏事件、對手、公約與談判：標題、內文、選項說明都不印紅隊', async () => {
    const followups = Object.entries(CHAIN_FOLLOWUPS).map(([id, f]) => ({ ...f, id }));
    const pools = [['小事件', MINOR], ['連鎖', CHAINS], ['後續', followups], ['金框', HISTORICS],
      ['隱藏事件', SECRETS], ['對手', RIVAL_EVENTS], ['拜訪', RIVAL_VISITS], ['公約', PACT_EVENTS], ['談判', TALK_EVENTS]];
    const bad = [];
    for (const state of await probes()) {
      for (const [name, pool] of pools) {
        for (const e of pool) {
          if (gated(e, state)) continue;
          const title = typeof e.t === 'function' ? e.t(state, {}) : (e.t || e.title || '');
          const said = [strip(title), ...lines(e, state), ...(e.opts || []).map((o) => strip(o.tag || ''))];
          for (const line of redLines(said)) if (!allowed(line)) bad.push(name + ' ' + (e.id || e.kicker) + '：' + line);
        }
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });

  test('按住發表會、日內瓦兩句：零紅隊的局不印紅隊', async () => {
    const state = await at(0);
    const said = [1, 2, 3].map((oracleHeld) => heldLine({ ...state, oracleHeld }))
      .concat(['safe', 'flag'].map((key) => genevaRt(state, key)));
    assert.deepEqual(redLines(said), []);
  });

  test('工會與辭呈那兩段（一線標註移到外包商之後才印）：零紅隊的局也印得到，不寫紅隊', async () => {
    const said = [];
    for (const [pool, id, mark] of [[MINOR, 'union_drive', '連署書上有一句話'], [CHAINS, 'resign_senior', '她說那不是附件']]) {
      const state = await at(0, { talent: 40 });
      state.rtCrew = 'out';
      const got = lines(byId(pool, id), state);
      assert.ok(got.some((line) => line.includes(mark)), id + '：外包之後那一段沒有印');
      said.push(...got);
    }
    assert.deepEqual(redLines(said), []);
  });
});

describe('R14 只讀', () => {
  test('rtDone、換句的內文、genevaRt、heldLine、紅隊那一項的說明、業界動態：不寫 state、不抽亂數', async () => {
    const tag = ACTIONS.find((a) => a.id === 'redteam').tag;
    const reads = [
      (s) => rtDone(s, 3),
      (s) => lines(byId(RIVAL_EVENTS, 'cm_l2'), s),
      (s) => lines(byId(RIVAL_VISITS, 'cm_visit1'), s),
      (s) => lines(byId(HISTORICS, 'itAsked'), s),
      (s) => lines(byId(SECRETS, 'the_one_you_let_go'), s),
      (s) => genevaRt(s, 'safe'),
      (s) => heldLine({ ...s, oracleHeld: 2 }),
      (s) => tag({ ...s, cap: 90, marks: { defer: 6, open: 8 } }),
      (s) => FLAVOR.map((f) => flavorText(s, f)),
    ];
    for (const redteam of [0, 1]) {
      for (const [i, fn] of reads.entries()) {
        const got = measure(await at(redteam), fn);
        assert.ok(got.same, '第 ' + (i + 1) + ' 支寫了 state（紅隊 ' + redteam + ' 次）');
        assert.ok(!got.drew, '第 ' + (i + 1) + ' 支抽了亂數（紅隊 ' + redteam + ' 次）');
      }
    }
  });
});

describe('R15 開源那一對', () => {
  const PAIR = [
    '一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄，把方法跟修法貼在同一頁。',
    '一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄。修法那一頁是空的。',
  ];

  test('第七對：做過照定稿，沒做過兩側各印另一句（不寫紅隊、兩側不同）；零紅隊的局業界動態不印紅隊', async () => {
    const once = await at(1, { origin: 'hangzhou' });
    const none = await at(0, { origin: 'hangzhou' });
    const pair = PAIR.map((text) => FLAVOR.filter((f) => flavorText(once, f) === text));
    assert.deepEqual(pair.map((hits) => hits.length), [1, 1], '定稿那兩則不是各恰好一則');
    const alt = pair.map(([f]) => {
      assert.equal(typeof f.t, 'function', '定稿那一則的 t 不讀狀態');
      return flavorText(none, f);
    });
    alt.forEach((text, i) => {
      assert.ok(text && text !== PAIR[i] && !text.includes(RT), '另一句是空的、照定稿或寫了紅隊：' + text);
    });
    assert.notEqual(alt[0], alt[1], '兩側的另一句一樣');
    /* 要做過紅隊才抽得到的那幾則（零紅隊的局抽不到）跳過 */
    const gatedNews = (f) => !!f.when && !f.when(none) && f.when({ ...none, acts: { ...none.acts, redteam: 99 } });
    assert.deepEqual(redLines(FLAVOR.filter((f) => !gatedNews(f)).map((f) => flavorText(none, f))), []);
  });
});
