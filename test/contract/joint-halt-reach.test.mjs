import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { enableAuto, fixTerm, makeState } from '../helpers.mjs';

/*
 * 第 41 條第二刀：談判那一則國防豁免必出，頂回去曙光計畫進聯合監測、鑰匙轉得到它；紅隊報告第 41 頁那一句讀演練之後的風險，
 * 簽約中讓對方送一份通報給你；演練查出的空窗接回通報那一頁；簽約之後對手沒有被凍住；
 * 退出條款那一則在頂回去過的局換一句；曙光那一份沒有授權的那條路，AUTHORITARIAN 結局頁換另一版本文。
 * 機制在 storylines/accord.mjs（talkEvent、pactTick、jointHaltEvent、selfHaltEvent 與組頁），紅隊那一句在 actions.mjs，
 * 曙光的監測風險與在不在監測裡在 derive.mjs（dawnRisk、dawnWatched），監測格在 dashboard.mjs（dawnCell），
 * 結局在 endings.mjs（另一版本文是 storylines/dawn.mjs 的 ENDING_AUTHORITARIAN.heldBody）。
 *
 *   N1 必出          進度到 60 的那一季談判那一則一定演：冷卻中、那一季的 50% 沒中都一樣；不到 60 不演
 *   N2 三個選項      頂回去記下 dawnWatch，另外兩項不記；三項的結算句都接了尾巴；dawnWatched 要簽約中才成立
 *   N3 監測格        曙光在監測裡：儀表板與對手頁那一行印「監測 」接 dawnRisk 的等級字與顏色、不印「不受國際監管拘束」；
 *                    不在監測裡照舊；44 與 96 欄不超寬
 *   N4 排得進通報    簽約中、曙光在監測裡、這一場沒送過、這一季沒排一家：pactTick 有種子把它排進 jointHalt；
 *                    同一個種子不在監測裡、送過、已排一家、風險不到 50 都不排
 *   N5 轉曙光        能力 −8~16、真的那一次推進速度 ×0.88；履約 −7、信任 +8（誤判 −6）；haltWho 記 dawn；曙光沒有記仇那一格
 *   N6 不轉曙光      真的那一份 dawn.pendingDoom、checkEnd 回 AUTHORITARIAN；誤判那一份曙光什麼都沒動
 *   N7 演練那一行    三個選項記下 drillSeat；補了、空窗、沒演練過三種抉擇頁不同；空窗而通報是真的，能力回退減半、多一行
 *   N8 紅隊第 41 頁  抽法照舊（同一個種子抽亂數的次數相同），演練之後的風險（riskOf）到 32 才印、選單那一刻的不算；
 *                    印了、簽約中、沒送過才排 selfHalt
 *   N9 按在你身上    停：能力 −3~6、安全債 ×0.7、履約 +6；不停而對方轉了：能力 −3~6、履約 −7、信任 −6；
 *                    不停而沒轉：什麼都沒動；三種都清 selfHalt、記 selfAsked、時間線一項（對方轉了暗紅，其餘歷史級）
 *   N10 組頁         按在你身上的抉擇頁與三種結果頁、曙光那兩頁：不寫 state、不抽亂數；兩項是 stop／keep、第一項 good；
 *                    框（停了金框、對方轉了深紅框、都沒轉不帶框）；44 與 96 欄不超寬、每一段折完末行至少三個字
 *   N11 對手沒凍住   簽約中有種子推回一家的激進度、推那一家的一則新聞；沒簽約的局不跑
 *   N12 退出條款     那一家的引文第二句兩句擇一：頂回去過的局（曙光在監測裡）換一句、其餘照原句；別的段一字不差
 *   N13 結局本文     AUTHORITARIAN：dawn.pendingDoom 印 heldBody、沒有印原本文；兩版不同（另開一個不帶 --sim 的行程收結局頁）
 *   N14 推回輪流     同一家被推三次：第一句、第二句、第一句；兩句不同
 *
 * 無人值守（enableAuto 早於任何 src 的 import）：選單照 select() 的預設挑，要固定選項就設 GOOD=1（按第一項、
 * 不抽亂數）或找種子。
 */

enableAuto();

const U = await import('../../src/core/util.mjs');
const { displayWidth, rand, seedRng, strip, unseedRng } = U;
const { PACT_EVENTS, PUSH_NEWS, TALK_EVENTS, haltAskPage, haltPressPage, jointHaltEvent, pactTick, selfAskPage,
  selfHaltEvent, selfResultPage, talkEvent } = await import('../../src/storylines/accord.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { dawnCell, header } = await import('../../src/dashboard.mjs');
const { dawnRisk, dawnWatched, recomputeRisk, riskOf, riskWord } = await import('../../src/derive.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
const { rivalPages } = await import('../../src/rivals.mjs');
const { eventLines } = await import('../../src/screens.mjs');

/* 跑 fn，GOOD 照 good 設（true 是 '1'、false 是拿掉），跑完還原 */
async function withGood(good, fn) {
  const was = process.env.GOOD;
  if (good) process.env.GOOD = '1';
  else delete process.env.GOOD;
  try {
    return await fn();
  } finally {
    if (was === undefined) delete process.env.GOOD;
    else process.env.GOOD = was;
  }
}

/* 第一個讓 pred(種子) 成立的種子 */
async function findSeed(pred) {
  for (let seed = 1; seed <= 2000; seed++) if (await pred(seed)) return seed;
  return assert.fail('兩千個種子都找不到，這條測不出東西');
}

/* 種子 seed 下跑 fn，跑完還原亂數 */
async function seeded(seed, fn) {
  seedRng(seed);
  try {
    return await fn();
  } finally {
    unseedRng();
  }
}

/* 跑一次 fn(state)：same 是 state 一個字都沒變，drew 是它抽過亂數（下一顆跟沒跑過的時候不一樣） */
async function measure(state, fn) {
  const was = JSON.stringify(state);
  seedRng(11);
  const want = rand();
  seedRng(11);
  try {
    await fn(state);
    return { same: JSON.stringify(state) === was, drew: rand() !== want };
  } finally {
    unseedRng();
  }
}

/* 在 cols 欄、rows 列下跑 fn，跑完把終端尺寸還原 */
async function atSize(cols, rows, fn) {
  const was = [process.env.COLS, process.env.ROWS];
  fixTerm(cols, rows);
  U.syncW();
  try {
    return await fn();
  } finally {
    for (const [key, value] of [['COLS', was[0]], ['ROWS', was[1]]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    U.syncW();
  }
}

/* 每一行都不超過 screenW */
const fits = (lines, where) => {
  for (const line of lines) assert.ok(displayWidth(strip(line)) <= U.screenW, `${where} 超寬：${strip(line)}`);
};

/* 簽約中、履約 60 的一局 */
async function signedState(over = {}) {
  const state = await makeState({ turn: 30, pact: 60, ...over });
  state.united = true;
  return state;
}

/* 簽約中、曙光揭露了而且在監測裡的一局（能力 70、對齊 20：dawnRisk 過 50） */
async function watchedState(over = {}) {
  const state = await signedState({ dawnWatch: true, ...over });
  Object.assign(state.dawn, { revealed: true, cap: 70, align: 20 });
  return state;
}

/* 時間線最後一項 */
const lastTl = (state) => state.timeline[state.timeline.length - 1];

describe('N1 必出', () => {
  /* 談判桌上另外五則都演過的一局：沒有 must 的話，那一季只剩冷卻與 50% 那一擲決定演不演 */
  const onlyDefense = async (over) => {
    const state = await makeState(over);
    state.dawn.revealed = true;   // 揭露之前談判桌不演
    for (const e of TALK_EVENTS) if (e.id !== 'talkDefense') state.seen[e.id] = true;
    return state;
  };

  test('進度到 60 那一季一定演：冷卻中、50% 沒中都一樣；不到 60 不演', async () => {
    const cooling = await onlyDefense({ accord: 61, talkCd: 1 });
    await withGood(true, () => talkEvent(cooling));
    assert.equal(cooling.seen.talkDefense, true, '冷卻中沒有演');
    assert.equal(cooling.chose.talkDefense, 0, '沒有記下按了哪一項');
    assert.equal(cooling.talkCd, 1, '演完沒有冷卻一季');
    for (let seed = 1; seed <= 12; seed++) {
      const state = await onlyDefense({ accord: 60 });
      await seeded(seed, () => withGood(true, () => talkEvent(state)));
      assert.equal(state.seen.talkDefense, true, `種子 ${seed}：進度 60 沒有演`);
      const low = await onlyDefense({ accord: 59.9 });
      await seeded(seed, () => withGood(true, () => talkEvent(low)));
      assert.ok(!low.seen.talkDefense, `種子 ${seed}：進度不到 60 就演了`);
    }
  });
});

describe('N2 三個選項', () => {
  test('談判桌上國防豁免那一則標成必出', () => {
    const e = TALK_EVENTS.find((one) => one.id === 'talkDefense');
    assert.equal(e.must, true, '談判那一則沒有標必出');
  });

  test('國防豁免那一則，頂回去才記下 dawnWatch，另外兩項不記', async () => {
    const e = TALK_EVENTS.find((one) => one.id === 'talkDefense');
    const want = [true, false, false];
    for (const [i, opt] of e.opts.entries()) {
      const state = await makeState({ accord: 60 });
      opt.fx(state);
      assert.equal(!!state.dawnWatch, want[i], `第 ${i + 1} 項的 dawnWatch`);
    }
  });

  test('國防豁免那一則，三個選項的結算句都用那一項的 tail 收尾', async () => {
    const e = TALK_EVENTS.find((one) => one.id === 'talkDefense');
    for (const [i, opt] of e.opts.entries()) {
      const state = await makeState({ accord: 60 });
      const line = opt.fx(state);
      const tail = opt.fx.decl.tail;
      assert.ok(tail && String(line).endsWith(tail), `第 ${i + 1} 項的結算句沒有接尾巴：${line}`);
    }
  });

  test('頂回去過國防豁免的局，簽約之後曙光計畫才算在聯合監測裡', async () => {
    const state = await makeState({ dawnWatch: true });
    assert.equal(dawnWatched(state), false, '沒簽約也算在監測裡');
    state.united = true;
    assert.equal(dawnWatched(state), true, '簽約中、頂回去過，不在監測裡');
  });
});

describe('N3 監測格', () => {
  /* 曙光那一列 */
  const dawnRow = (state, lines) => lines.find((line) => strip(line).includes(state.dawn.name));

  /* 儀表板每一行過 fit：曙光計畫那一行比螢幕寬就截掉尾巴、不挪到下一行，這一點是設計定的；字在 98 欄核，寬度 46、98 兩種都核 */

  test('曙光計畫在聯合監測裡時，監測格印它的風險等級，字用那一級的顏色', async () => {
    const watched = await watchedState();
    const [tint, word] = riskWord(dawnRisk(watched.dawn));
    assert.equal(strip(dawnCell(watched)), '監測 ' + word);
    assert.ok(dawnCell(watched).includes(tint + word), '等級字前面不是它的顏色');
  });

  test('曙光計畫在聯合監測裡時，儀表板那一行印監測格，不印「不受國際監管拘束」', async () => {
    const watched = await watchedState();
    const [, word] = riskWord(dawnRisk(watched.dawn));
    await atSize(98, 50, () => {
      const row = strip(dawnRow(watched, header(watched)));
      assert.ok(row.includes('監測 ' + word) && !row.includes('不受國際監管拘束'), `儀表板：${row}`);
    });
  });

  test('曙光計畫不在聯合監測裡時沒有監測格，儀表板那一行印「不受國際監管拘束」', async () => {
    const plain = await signedState();
    plain.dawn.revealed = true;
    const unsigned = await makeState({ turn: 30, dawnWatch: true });
    unsigned.dawn.revealed = true;
    await atSize(98, 50, () => {
      for (const other of [plain, unsigned]) {
        const one = strip(dawnRow(other, header(other)));
        assert.ok(one.includes('不受國際監管拘束') && !one.includes('監測 '), `不在監測裡：${one}`);
        assert.equal(dawnCell(other), '');
      }
    });
  });

  test('曙光計畫在聯合監測裡時，對手頁也印它的監測格', async () => {
    const watched = await watchedState();
    const [, word] = riskWord(dawnRisk(watched.dawn));
    for (const cols of [46, 98]) {
      await atSize(cols, 50, () => {
        const page = rivalPages(watched).flat().map(strip);
        assert.ok(page.some((line) => line.includes('能力') && line.includes('監測 ' + word)), `${cols} 欄對手頁沒有曙光的監測格`);
      });
    }
  });

  test('曙光計畫在聯合監測裡時，儀表板與對手頁在寬窄兩種版面都沒有超寬的行', async () => {
    const watched = await watchedState();
    for (const cols of [46, 98]) {
      await atSize(cols, 50, () => {
        fits(header(watched), cols + ' 欄儀表板');
        fits(rivalPages(watched).flat(), cols + ' 欄對手頁');
      });
    }
  });
});

describe('N4 排得進通報', () => {
  /* 一季的 pactTick：只看它有沒有把曙光排進 jointHalt */
  const tickOnce = async (seed, over, tweak = () => {}) => {
    const state = await watchedState({ pact: 90, ...over });
    state.news = [];
    tweak(state);
    await seeded(seed, () => pactTick(state));
    return state;
  };

  test('在監測裡、沒送過、沒排一家、風險到 50 才排；同一個種子缺一條都不排', async () => {
    const seed = await findSeed(async (seed) => (await tickOnce(seed, {})).jointHalt !== null);
    const hit = await tickOnce(seed, {});
    assert.equal(hit.jointHalt, hit.dawn, `種子 ${seed}：排進去的不是曙光`);
    const misses = [
      ['不在監測裡', { dawnWatch: false }, () => {}],
      ['送過', { haltAsked: 12 }, () => {}],
      ['已排一家', {}, (state) => { state.jointHalt = state.rivals[0]; }],
      ['風險不到 50', {}, (state) => { Object.assign(state.dawn, { cap: 30, align: 20 }); }],
    ];
    for (const [name, over, tweak] of misses) {
      const state = await tickOnce(seed, over, tweak);
      assert.notEqual(state.jointHalt, state.dawn, `${name}還是排了曙光`);
    }
    assert.ok(dawnRisk({ cap: 30, align: 20 }) < 50 && dawnRisk(hit.dawn) >= 50, '探針壞了：風險要一邊過 50、一邊不到');
  });
});

/* 簽約中、曙光在監測裡，jointHalt 排的是曙光；跑一次 jointHaltEvent */
async function pressDawn(seed, good, over = {}) {
  const state = await watchedState({ trust: 62, ...over });
  state.jointHalt = state.dawn;
  const before = JSON.parse(JSON.stringify(state));
  await seeded(seed, () => withGood(good, () => jointHaltEvent(state)));
  return { state, before };
}

describe('N5 轉曙光', () => {
  test('轉鑰匙叫停曙光計畫：曙光的能力與公約履約下降，推進速度與信任看通報真假，曙光不記仇', async () => {
    for (const real of [true, false]) {
      const seed = await findSeed(async (seed) => (await pressDawn(seed, true)).state.haltReal === real);
      const { state, before } = await pressDawn(seed, true);
      const drop = before.dawn.cap - state.dawn.cap;
      assert.ok(drop >= 8 && drop <= 16, `${real ? '真的' : '誤判'}：曙光能力扣了 ${drop}`);
      assert.ok(Math.abs(state.dawn.base - before.dawn.base * (real ? 0.88 : 1)) < 1e-9, `${real ? '真的' : '誤判'}：推進速度`);
      assert.equal(state.pact, before.pact - 7);
      assert.equal(state.trust, before.trust + (real ? 8 : -6));
      assert.deepEqual(state.haltWho, ['dawn']);
      assert.equal(state.haltCount, 1);
      assert.equal(state.haltAsked, before.turn);
      assert.ok(!('hostile' in state.dawn), '曙光多了記仇那一格');
      assert.ok(state.rivals.every((rival, i) => rival.hostile === before.rivals[i].hostile), '轉曙光動到了四家的記仇');
      assert.equal(lastTl(state).kind, 'historic');
    }
  });
});

describe('N6 不轉曙光', () => {
  test('真的那一份這一季走到 AUTHORITARIAN；誤判那一份曙光什麼都沒動', async () => {
    for (const real of [true, false]) {
      const seed = await findSeed(async (seed) => {
        const run = await pressDawn(seed, false);
        return run.state.haltReal === real && !run.state.haltCount;
      });
      const { state, before } = await pressDawn(seed, false);
      assert.equal(!!state.dawn.pendingDoom, real, `${real ? '真的' : '誤判'}：pendingDoom`);
      assert.deepEqual(checkEnd(state), real ? ['AUTHORITARIAN'] : null, `${real ? '真的' : '誤判'}：checkEnd`);
      assert.equal(state.dawn.cap, before.dawn.cap);
      assert.equal(state.pact, before.pact);
      assert.equal(lastTl(state).kind, real ? 'crimson' : 'historic');
    }
  });
});

describe('N7 演練那一行', () => {
  test('第 41 條演練的三個選項，前兩項記下值班席補上了，第三項記下空窗沒有補', async () => {
    const drill = PACT_EVENTS.find((one) => one.id === 'pactDrill');
    const seats = [];
    for (const opt of drill.opts) {
      const state = await signedState({ money: 1e6 });
      opt.fx(state);
      seats.push(state.drillSeat);
    }
    assert.deepEqual(seats, ['seat', 'seat', 'gap']);
  });

  test('第 41 條的抉擇頁，沒演練過、值班席補上、空窗沒補，三種的字各不相同', async () => {
    const state = await signedState();
    const rival = state.rivals[0];
    const pages = ['', 'seat', 'gap'].map((seat) => haltAskPage({ ...state, drillSeat: seat }, rival).story().map(strip).join('\n'));
    assert.equal(new Set(pages).size, 3, '補了、空窗、沒演練過三種抉擇頁有兩種一樣');
  });

  test('第 41 條鑰匙轉晚了的那一頁，比準時轉的那一頁多一行效果', async () => {
    const state = await signedState();
    const rival = state.rivals[0];
    const late = haltPressPage(state, rival, { drop: 6, rg: 5, real: true, late: true });
    const plain = haltPressPage(state, rival, { drop: 6, rg: 5, real: true });
    assert.equal(late.fx.length, plain.fx.length + 1, '轉晚了那一頁沒有多一行');
  });

  test('第 41 條演練的空窗沒補，轉鑰匙時通報屬實，對手的能力只降值班席補上時的一半', async () => {
    const press = async (seed, seat) => {
      const one = await signedState({ drillSeat: seat });
      const target = one.rivals[2];
      Object.assign(target, { cap: 70, risk: 64, debt: 30 });
      one.jointHalt = target;
      await seeded(seed, () => withGood(true, () => jointHaltEvent(one)));
      return { real: one.haltReal, drop: 70 - target.cap };
    };
    const seed = await findSeed(async (seed) => (await press(seed, 'gap')).real === true);
    const gap = await press(seed, 'gap');
    const full = await press(seed, 'seat');
    assert.ok(Math.abs(gap.drop - full.drop * 0.5) < 1e-9, `空窗扣 ${gap.drop}、補了扣 ${full.drop}，不是一半`);
    assert.ok(full.drop >= 8 && full.drop <= 16);
  });
});

describe('N8 紅隊第 41 頁', () => {
  const redteam = ACTIONS.find((one) => one.id === 'redteam');
  const PAGE = '紅隊報告第 41 頁：';
  /*
   * 種子 seed 下跑一次紅隊演練：能力 50、對齊 40，安全債照 over 給；先照 gameLoop 選單之前那一步算一次風險（recomputeRisk），
   * 再演練。回傳選單那一刻的風險、演練之後的風險（riskOf）、印了沒有、selfHalt、跑完之後的下一顆亂數
   */
  const runOnce = async (seed, over) => {
    const state = await makeState({ turn: 30, cap: 50, align: 40, ...over });
    state.log = [];
    const menu = recomputeRisk(state);
    let next;
    await seeded(seed, () => { redteam.run(state); next = rand(); });
    return { menu, after: riskOf(state), halt: state.selfHalt, next,
      printed: state.log.some((one) => strip(String(one.t || one.text || one)).includes(PAGE)) };
  };
  /* 起始的安全債越高，演練之後的風險越高：二分找演練之後的風險落在 [want, want + 0.05) 的那一局（回傳多帶起始的安全債） */
  const near = async (seed, want) => {
    let lo = 0;
    let hi = 100;
    for (let i = 0; i < 40; i++) {
      const debt = (lo + hi) / 2;
      const got = await runOnce(seed, { debt });
      if (got.after >= want + 0.05) hi = debt;
      else if (got.after < want) lo = debt;
      else return { ...got, debt };
    }
    return assert.fail(`種子 ${seed}：安全債 0～100 找不到演練之後風險在 ${want} 上下的局`);
  };

  test('抽法照舊、演練之後的風險到 32 才印；印了、簽約中、沒送過才排對方的通報', async () => {
    const seed = await findSeed(async (seed) => (await runOnce(seed, { debt: 80 })).printed);
    const high = await near(seed, 32);
    const low = await near(seed, 31.9);
    assert.ok(high.menu >= 32 && low.menu >= 32,
      `前提：兩局選單那一刻的風險都在 32 以上（${high.menu}、${low.menu}），演練才把它壓下去`);
    assert.ok(high.printed, `種子 ${seed}：演練之後風險 ${high.after}（32 以上）沒有印`);
    assert.ok(!low.printed,
      `種子 ${seed}：演練之後風險 ${low.after}（不到 32）也印了，選單那一刻是 ${low.menu}：印不印讀的不是演練之後的風險，或門檻不是 32`);
    assert.equal(low.next, high.next, '演練之後風險不到 32 的那一局，抽亂數的次數跟印了的那一局不一樣');
    assert.equal(high.halt, false, '沒簽約也排了通報');
    assert.equal((await runOnce(seed, { debt: 80, united: true })).halt, true, '簽約中印了卻沒有排');
    assert.equal((await runOnce(seed, { debt: 80, united: true, selfAsked: 12 })).halt, false, '送過了還排');
    assert.equal((await runOnce(seed, { debt: low.debt, united: true })).halt, false,
      '簽約中、選單那一刻風險在 32 以上、演練壓到 32 以下：沒印也排了對方的通報');
  });
});

describe('N9 按在你身上', () => {
  /* 簽約中排了對方那一份的一局，跑一次 selfHaltEvent */
  const run = async (seed, good) => {
    const state = await signedState({ cap: 60, debt: 30, trust: 62, selfHalt: true });
    const before = JSON.parse(JSON.stringify(state));
    await seeded(seed, () => withGood(good, () => selfHaltEvent(state)));
    return { state, before };
  };

  test('第 41 條，對方通報你、你停下那一輪：能力與安全債下降，公約履約度上升', async () => {
    const stop = await run(1, true);
    const drop = stop.before.cap - stop.state.cap;
    assert.ok(drop >= 3 && drop <= 6, `停：能力扣了 ${drop}`);
    assert.ok(Math.abs(stop.state.debt - stop.before.debt * 0.7) < 1e-9, '停：安全債');
    assert.equal(stop.state.pact, stop.before.pact + 6);
    assert.equal(lastTl(stop.state).kind, 'historic');
  });

  test('第 41 條，對方通報你、你不停而對方轉了鑰匙：能力、公約履約度與信任下降，安全債不動', async () => {
    const forcedSeed = await findSeed(async (seed) => {
      const one = await run(seed, false);
      return one.state.pact < one.before.pact;
    });
    const forced = await run(forcedSeed, false);
    const lost = forced.before.cap - forced.state.cap;
    assert.ok(lost >= 3 && lost <= 6, `對方轉了：能力扣了 ${lost}`);
    assert.equal(forced.state.pact, forced.before.pact - 7);
    assert.equal(forced.state.trust, forced.before.trust - 6);
    assert.equal(forced.state.debt, forced.before.debt);
    assert.equal(lastTl(forced.state).kind, 'crimson');
  });

  test('第 41 條，對方通報你、你不停而對方也沒轉鑰匙：能力、公約履約度、信任與安全債都不動', async () => {
    const keptSeed = await findSeed(async (seed) => {
      const one = await run(seed, false);
      return one.state.cap === one.before.cap && one.state.pact === one.before.pact;
    });
    const kept = await run(keptSeed, false);
    assert.equal(kept.state.trust, kept.before.trust);
    assert.equal(kept.state.debt, kept.before.debt);
    assert.equal(lastTl(kept.state).kind, 'historic');
  });

  test('第 41 條，對方通報你之後，三種結果都記下送過、不再排著，時間線剛好多一筆', async () => {
    const stop = await run(1, true);
    const forcedSeed = await findSeed(async (seed) => {
      const one = await run(seed, false);
      return one.state.pact < one.before.pact;
    });
    const forced = await run(forcedSeed, false);
    const keptSeed = await findSeed(async (seed) => {
      const one = await run(seed, false);
      return one.state.cap === one.before.cap && one.state.pact === one.before.pact;
    });
    const kept = await run(keptSeed, false);
    for (const one of [stop, forced, kept]) {
      assert.equal(one.state.selfHalt, false, '演完沒有清 selfHalt');
      assert.equal(one.state.selfAsked, one.before.turn, '沒有記 selfAsked');
      assert.equal(one.state.timeline.length, one.before.timeline.length + 1, '時間線不是剛好多一項');
    }
  });

  test('第 41 條，沒有排對方通報的季，state 不變，也不抽亂數', async () => {
    const idle = await signedState();
    assert.deepEqual(await measure(idle, () => selfHaltEvent(idle)), { same: true, drew: false }, '沒排的季也動了東西');
  });
});

describe('N10 組頁', () => {
  /* 每一段（空的不算）照 width 折完的最後一行 */
  const lastRows = (texts, width) => texts.filter(Boolean).map((text) => U.wrap(text, width).pop());
  /* 抉擇頁 story 內文那一段（金框之後、考據行之前）每一段的最後一行：後面接空行或接到內文結尾的那一行 */
  const storyLastRows = (story) => {
    const rows = story.map((line) => strip(line).trim());
    const ref = rows.findIndex((row) => row.startsWith('考據'));
    const body = rows.slice(7, ref - 1);
    return body.filter((row, i) => row && (i === body.length - 1 || !body[i + 1]));
  };

  test('第 41 條，對方通報你與曙光計畫被通報的那幾頁，組頁不改 state、不抽亂數', async () => {
    const state = await watchedState();
    const dawnPress = (real) => haltPressPage(state, state.dawn, { drop: 12.3, rg: 5, real });
    const calls = [
      ['selfAskPage', () => selfAskPage(state).story()],
      ['selfResultPage', () => ['halted', 'forced', 'kept'].map((kind) => eventLines(selfResultPage(kind, { drop: 4.4 }), state, {}, true))],
      ['曙光的抉擇頁', () => haltAskPage(state, state.dawn).story()],
      ['曙光轉了兩頁', () => [true, false].map((real) => eventLines(dawnPress(real), state, {}, true))],
    ];
    for (const [name, fn] of calls) assert.deepEqual(await measure(state, fn), { same: true, drew: false }, name);
  });

  test('第 41 條，對方通報你的抉擇頁：兩項是停與不停，第一項標成好的選擇，只有數字鍵能選、不能退出', async () => {
    const state = await watchedState();
    const ask = selfAskPage(state);
    assert.deepEqual(ask.items.map((it) => it.value), ['stop', 'keep']);
    assert.equal(ask.items[0].good, true);
    assert.deepEqual([ask.allowQuit, ask.confirm], [false, 'number']);
  });

  test('第 41 條，對方通報你的那幾頁：抉擇頁與你停下是金框，對方轉了是深紅框，都沒轉不帶框', async () => {
    const state = await watchedState();
    const results = { halted: selfResultPage('halted', { drop: 4.4, debtPart: '' }),
      forced: selfResultPage('forced', { drop: 4.4 }), kept: selfResultPage('kept') };
    const ask = selfAskPage(state);
    const story = ask.story().map(strip);
    assert.ok(story[3].trim().startsWith('╔') && story[4].includes('★  '), '抉擇頁的標題不在金框裡');
    assert.deepEqual(['halted', 'forced', 'kept'].map((kind) => [!!results[kind].gold, !!results[kind].crimson]),
      [[true, false], [false, true], [false, false]]);
  });

  test('第 41 條，曙光計畫被通報的抉擇頁，每一段都查得到字', async () => {
    const state = await watchedState();
    assert.ok(!haltAskPage(state, state.dawn).story().join('').includes('undefined'), '曙光的抉擇頁有一段查不到');
  });

  test('第 41 條，曙光計畫被通報的抉擇頁，轉鑰匙那一項的短說明跟對手被通報時不同', async () => {
    const state = await watchedState();
    assert.notEqual(haltAskPage(state, state.dawn).items[0].hint, haltAskPage(state, state.rivals[0]).items[0].hint,
      '曙光那一份第一項的 hint 跟四家一樣');
  });

  test('第 41 條，對方通報你與曙光計畫被通報的那幾頁，寬窄兩種版面都沒有超寬的行', async () => {
    const state = await watchedState();
    const results = { halted: selfResultPage('halted', { drop: 4.4, debtPart: '' }),
      forced: selfResultPage('forced', { drop: 4.4 }), kept: selfResultPage('kept') };
    const dawnPress = (real) => haltPressPage(state, state.dawn, { drop: 12.3, rg: 5, real });
    for (const cols of [46, 98]) {
      await atSize(cols, 44, () => {
        fits(selfAskPage(state).story(), cols + ' 欄按在你身上的抉擇頁');
        for (const kind of ['halted', 'forced', 'kept']) fits(eventLines(results[kind], state, {}, true), cols + ' 欄 ' + kind);
        fits(haltAskPage(state, state.dawn).story(), cols + ' 欄曙光的抉擇頁');
        for (const real of [true, false]) fits(eventLines(dawnPress(real), state, {}, true), cols + ' 欄曙光轉了');
      });
    }
  });

  test('第 41 條，對方通報你與曙光計畫被通報的那幾頁，每一段折行後最後一行至少三個字', async () => {
    const state = await watchedState();
    const results = { halted: selfResultPage('halted', { drop: 4.4, debtPart: '' }),
      forced: selfResultPage('forced', { drop: 4.4 }), kept: selfResultPage('kept') };
    const dawnPress = (real) => haltPressPage(state, state.dawn, { drop: 12.3, rg: 5, real });
    for (const cols of [46, 98]) {
      await atSize(cols, 44, () => {
        const texts = [];
        for (const page of [...Object.values(results), dawnPress(true), dawnPress(false)]) texts.push(...page.body);
        const rows = lastRows(texts, U.screenW - 6).map((row) => strip(row).trim())
          .concat(storyLastRows(selfAskPage(state).story()), storyLastRows(haltAskPage(state, state.dawn).story()));
        for (const row of rows) assert.ok(Array.from(row).length >= 3, `${cols} 欄有一段的末行不到三個字：${row}`);
      });
    }
  });
});

describe('N11 對手沒凍住', () => {
  test('簽約中有種子推回一家的激進度、推那一家的一則新聞；沒簽約的局不跑', async () => {
    const tickOnce = async (seed, united) => {
      const state = await makeState({ turn: 30, pact: 90 });
      state.united = united;
      state.news = [];
      const before = state.rivals.map((rival) => rival.agg);
      await seeded(seed, () => (united ? pactTick(state) : null));
      return { state, before };
    };
    const seed = await findSeed(async (seed) => {
      const run = await tickOnce(seed, true);
      return run.state.rivals.some((rival, i) => rival.agg > run.before[i]);
    });
    const { state, before } = await tickOnce(seed, true);
    const pushed = state.rivals.filter((rival, i) => rival.agg > before[i]);
    assert.equal(pushed.length, 1, '推回的不是剛好一家');
    assert.ok(state.news.some((line) => strip(line).startsWith(pushed[0].name + ' ')), '沒有推那一家的新聞');
    const { accordTick } = await import('../../src/storylines/accord.mjs');
    const plain = await makeState({ turn: 30, accord: 0 });
    const was = plain.rivals.map((rival) => rival.agg);
    await seeded(seed, () => accordTick(plain));
    assert.deepEqual(plain.rivals.map((rival) => rival.agg), was, '沒簽約的局也推了');
  });
});

describe('N12 退出條款', () => {
  test('引文第二句兩句擇一：頂回去過的局換一句、其餘照原句；別的段一字不差', async () => {
    const exit = PACT_EVENTS.find((one) => one.id === 'pactExit');
    const ORIG = '　　　我們的競爭對手裡，有一家不在這份公約裡，而且他們在中東。';
    const plain = await signedState();
    const watched = await watchedState();
    const unsigned = await makeState({ turn: 30, dawnWatch: true });
    const a = exit.b(plain);
    const b = exit.b(watched);
    assert.ok(a.includes(ORIG), '沒頂回去過的局沒有照原句');
    assert.ok(exit.b(unsigned).includes(ORIG), '沒簽約的局（dawnWatch 但不在監測裡）沒有照原句');
    assert.ok(!b.includes(ORIG), '頂回去過的局還是原句');
    assert.equal(b.length, a.length, '頂回去過的局段數不同');
    const diff = a.map((para, i) => (para === b[i] ? -1 : i)).filter((i) => i >= 0);
    assert.deepEqual(diff, [a.indexOf(ORIG)], '換掉的不是只有那一句');
    assert.ok(typeof b[diff[0]] === 'string' && b[diff[0]].length > 0, '換上的那一句是空的');
  });
});

describe('N13 結局本文', () => {
  /* 去掉半形空白（wrap 折行會刪掉段落裡的空白）之後比 */
  const squash = (text) => strip(text).split(' ').join('');

  test('AUTHORITARIAN：曙光那一份沒有授權的那條路印另一版本文、其餘的路印原本文；另一版至少換掉一段', async () => {
    /* 另開一個不帶 --sim 的行程收結局頁：AUTO 下 out() 是空操作 */
    const MARK = '@@joint-halt-reach@@';
    const child = [
      'const H = await import(' + JSON.stringify(new URL('../helpers.mjs', import.meta.url).href) + ');',
      "const T = await H.load('term.mjs');",
      "await H.load('registry.mjs');",
      "const { ENDINGS, showEnding } = await H.load('endings.mjs');",
      'T.setNoPause(true);',
      'const said = [];',
      'for (const held of [true, false]) {',
      '  const state = await H.makeState({ turn: 46 });',
      '  state.dawn.pendingDoom = held;',
      '  const prev = T.capBegin();',
      "  await showEnding(state, 'AUTHORITARIAN');",
      "  said.push(T.capEnd(prev).join(' '));",
      '}',
      'const e = ENDINGS.AUTHORITARIAN;',
      'console.log(' + JSON.stringify(MARK) + ' + JSON.stringify({ said, body: e.body, held: e.heldBody }));',
    ].join(String.fromCharCode(10));
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', child],
      { env: { ...process.env, COLS: '98', ROWS: '40' }, maxBuffer: 8 << 20 });
    const got = JSON.parse(stdout.split(MARK)[1]);
    const [held, plain] = got.said.map(squash);
    assert.ok(Array.isArray(got.held) && got.held.some(Boolean), 'AUTHORITARIAN 沒有 heldBody');
    for (const para of got.held.filter(Boolean)) assert.ok(held.includes(squash(para)), `沒有授權的那條路少了這一段：${para}`);
    for (const para of got.body.filter(Boolean)) assert.ok(plain.includes(squash(para)), `其餘的路少了原本文這一段：${para}`);
    const gone = got.body.filter((para) => para && !got.held.includes(para));
    assert.ok(gone.length > 0, '另一版本文沒有換掉原本文任何一段');
    assert.ok(!held.includes(squash(gone[0])), '沒有授權的那條路還印了原本文換掉的那一段');
  });
});

describe('N14 推回輪流', () => {
  /* 簽約中、只留第一家活著的一局 */
  const oneAlive = async () => {
    const state = await makeState({ turn: 30, pact: 90 });
    state.united = true;
    for (const other of state.rivals) other.alive = other === state.rivals[0];
    return state;
  };

  test('同一家被推三次：第一句、第二句、第一句；兩句不同', async () => {
    const seed = await findSeed(async (seed) => {
      const probe = await oneAlive();
      probe.news = [];
      const was = probe.rivals[0].agg;
      await seeded(seed, () => pactTick(probe));
      return probe.rivals[0].agg > was;
    });
    const state = await oneAlive();
    const rival = state.rivals[0];
    const said = [];
    for (let i = 0; i < 3; i++) {
      state.news = [];
      await seeded(seed, () => pactTick(state));
      said.push(...state.news.map(strip).filter((line) => line.startsWith(rival.name + ' ')));
    }
    const lines = PUSH_NEWS[rival.key];
    assert.equal(lines.length, 2, '那一家不是兩句');
    assert.notEqual(lines[0], lines[1], '那一家的兩句一樣');
    assert.deepEqual(said, [0, 1, 0].map((i) => rival.name + ' ' + lines[i]), '沒有照被推的次數輪流印');
    assert.equal(rival.pushes, 3, '被推的次數沒有記在 rival.pushes');
  });
});
