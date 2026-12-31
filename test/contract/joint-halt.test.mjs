import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { enableAuto, fixTerm, makeState } from '../helpers.mjs';

/*
 * 第 41 條：聯合監測的通報、玩家轉不轉鑰匙、用過之後的自動暫停、對手列的監測格、UNITED 的評語，與公約失效那一季不照它送通報。
 * 機制在 storylines/accord.mjs（haltAlert、haltAuto、jointHaltEvent 與五頁的組頁；K10 另走 pactTick 與 selfHaltEvent），
 * 擲骰在 economy.mjs 的 tickRivals，監測格在 dashboard.mjs 的 monitorCell，評語在 endings.mjs。
 *
 *   K1 送不送通報      haltAlert 的真值表：簽約中、這一場沒送過、這一季沒排一家，而且嚴重或那一家風險到 50；
 *                      純讀、不抽亂數
 *   K2 擲骰排通報      tickRivals 災難那一擲中了：風險過 50 不嚴重、嚴重兩種都排進 jointHalt、不推事故句；
 *                      送過之後同一個種子，不嚴重的推事故句、嚴重的在履約 100 被自動停下、推一則新聞
 *   K3 轉了、是真的    能力降 8~16、安全投入 ×1.35、激進度 ×0.88、安全債 ×0.30、記仇；履約 −7、信任 +8；
 *                      haltCount、haltWho、haltAsked 各記一筆；時間線一項（歷史級）
 *   K4 轉了、是誤判    能力照降、安全投入／激進度／安全債不動、記仇；信任 −6、履約 −7；時間線那一項的字跟真的不同
 *   K5 不轉            真的那一份這一季結束在 RIVAL_DOOM；誤判那一份什麼都沒動；兩份都記下送過、
 *                      時間線一項（真的那一份暗紅、誤判那一份歷史級）、「這一季的後續」不多印字
 *   K6 一場一次        送過之後不再送；自動暫停在履約 100 一定停下、不推 haltWho、不記時間線；沒中那一擲什麼都不動；
 *                      沒簽約的局嚴重那一擲直接是終局，不抽自動暫停的亂數
 *   K7 監測格          簽約中每一家活著的對手列印風險等級的字與它的顏色、不印數字；沒簽約或解散的沒有；
 *                      對手頁每一家活著的多一行；44 與 96 欄不超寬
 *   K8 五頁組頁        抉擇頁、轉了之後兩種、不轉之後兩種：不寫 state、不抽亂數；框（抉擇頁是歷史級抉擇、轉了真的是好結果，金框；
 *                      轉了誤判是壞結果、不轉真的走到終局，深紅框；不轉誤判是一般事件，不帶框），kicker 是「歷史級抉擇 · 」開頭、≤ 30 欄；
 *                      四家短名各畫一次不超寬、每一段折完末行至少三個字；自動暫停那一則接四家全名不超過 84 欄
 *   K9 結局評語        UNITED 的「那個按鈕被按下過」只給轉了而且是真的那一局
 *   K10 公約失效那一季  排了兩種通報（聯合監測的、紅隊報告讓對方送的）、同一季稍後公約失效：兩頁都不演、不抽亂數、
 *                      不記送過（再簽回來還有那一次）、被排的那一家這一季沒事；公約還在的同一季照演
 *
 * 無人值守（enableAuto 早於任何 src 的 import）：選單照 select() 的預設挑，要固定選項就設 GOOD=1（按第一項、
 * 不抽亂數）或找種子。K9 要收結局頁的行，而 AUTO 下 out() 是空操作，所以那一條另開一個不帶 --sim 的行程。
 */

enableAuto();

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng } = U;
const { HALT_AUTO_NEWS, haltAlert, haltAskPage, haltAuto, haltHoldPage, haltPressPage, jointHaltEvent, pactTick,
  selfHaltEvent } = await import('../../src/storylines/accord.mjs');
const { tickRivals } = await import('../../src/economy.mjs');
const { header, monitorCell } = await import('../../src/dashboard.mjs');
const { riskWord } = await import('../../src/derive.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
const { rivalPages } = await import('../../src/rivals.mjs');
const { eventLines, newsRows } = await import('../../src/screens.mjs');
const { menuLines } = await import('../../src/core/term.mjs');

const CRASH = '發生事故：';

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

/* 簽約中、履約 60 的一局 */
async function signedState(over = {}) {
  const state = await makeState({ turn: 30, pact: 60, ...over });
  state.united = true;
  return state;
}

describe('K1 送不送通報', () => {
  test('haltAlert：簽約中、沒送過、這一季沒排一家，嚴重或風險 50 才送；不寫 state、不抽亂數', async () => {
    const rows = [
      ['沒簽約、嚴重', (state) => { state.united = false; }, 90, true, false],
      ['嚴重、風險低', () => {}, 10, true, true],
      ['風險 50、不嚴重', () => {}, 50, false, true],
      ['風險 49.9、不嚴重', () => {}, 49.9, false, false],
      ['送過、嚴重', (state) => { state.haltAsked = 12; }, 90, true, false],
      ['這一季已排一家、嚴重', (state) => { state.jointHalt = state.rivals[1]; }, 90, true, false],
    ];
    for (const [name, setup, risk, severe, want] of rows) {
      const state = await signedState();
      const rival = state.rivals[0];
      rival.risk = risk;
      setup(state);
      assert.equal(haltAlert(state, rival, severe), want, name);
      let got;
      assert.deepEqual(await measure(state, () => { got = haltAlert(state, rival, severe); }),
        { same: true, drew: false }, name + '：寫了 state 或抽了亂數');
      assert.equal(got, want, name);
    }
  });
});

/*
 * tickRivals 的一局：只留 Heliacal，對齊 10、安全債 60，履約 100。能力 60 是風險過 50、能力不到 70（嚴重不了）；
 * 能力 80 是風險頂 100、災難那一擲中了就嚴重。asked 是 haltAsked。
 */
async function tickOnce(seed, cap, asked) {
  const state = await signedState({ pact: 100, haltAsked: asked });
  state.news = [];
  const rival = state.rivals[0];
  Object.assign(rival, { cap, align: 10, debt: 60 });
  for (const other of state.rivals) other.alive = other === rival;
  seedRng(seed);
  try {
    tickRivals(state);
  } finally {
    unseedRng();
  }
  return { state, rival, news: state.news.map(strip) };
}

describe('K2 擲骰排通報', () => {
  const crashed = (run) => run.news.some((line) => line.startsWith(run.rival.name + ' ' + CRASH));
  const autoLine = (run) => C.gray + run.rival.name + ' ' + HALT_AUTO_NEWS + C.reset;

  /* 風險過 50、不嚴重：排進通報、不推事故句；送過之後同一個種子推事故句 */
  const mild = async () => {
    const seed = await findSeed(async (seed) => crashed(await tickOnce(seed, 60, 30)));
    const first = await tickOnce(seed, 60, 0);
    const after = await tickOnce(seed, 60, 30);
    assert.equal(first.state.jointHalt, first.rival, `種子 ${seed}：沒有排進 jointHalt`);
    assert.ok(!first.rival.pendingDoom, '排了通報卻直接是終局');
    assert.ok(!crashed(first), '排了通報那一季還推了它的事故句');
    assert.ok(first.rival.risk >= 50 && first.rival.cap <= 70, '探針壞了：要風險過 50、能力不到 70');
    assert.equal(after.state.jointHalt, null, '送過之後還排了一家');
    assert.ok(crashed(after), '送過之後沒有走事故那一支');
  };

  /* 嚴重：排進通報；送過之後同一個種子在履約 100 被自動停下、推一則新聞、記進 rivalLast */
  const severe = async () => {
    const seed = await findSeed(async (seed) => {
      const run = await tickOnce(seed, 80, 30);
      return run.state.news.includes(autoLine(run));
    });
    const first = await tickOnce(seed, 80, 0);
    const after = await tickOnce(seed, 80, 30);
    assert.equal(first.state.jointHalt, first.rival, `種子 ${seed}：沒有排進 jointHalt`);
    assert.ok(!first.rival.pendingDoom, '排了通報卻直接是終局');
    assert.ok(!crashed(first), '排了通報那一季還推了它的事故句');
    assert.ok(!first.state.news.includes(autoLine(first)), '排了通報那一季還推了自動暫停那一則');
    assert.equal(after.state.jointHalt, null);
    assert.ok(!after.rival.pendingDoom, '自動停下了還是終局');
    const drop = first.rival.cap - after.rival.cap;
    assert.ok(drop >= 8 && drop <= 16, `自動暫停扣了 ${drop}，應該是 8~16`);
    assert.equal(after.state.news.filter((line) => line === autoLine(after)).length, 1, '自動暫停那一則不是剛好一則');
    assert.equal(after.state.rivalLast[after.rival.key].text, HALT_AUTO_NEWS);
  };

  test('風險過 50 不嚴重、嚴重兩種都排進通報；送過之後同一個種子，一個推事故句、一個被自動停下', async () => {
    await mild();
    await severe();
  });
});

/* 簽約中的一局，jointHalt 排的是 Antecessor；跑一次 jointHaltEvent，good 為真照 GOOD=1 按第一項 */
async function press(seed, good) {
  const state = await signedState({ trust: 62 });
  const rival = state.rivals[2];
  Object.assign(rival, { cap: 70, risk: 64, debt: 30 });
  state.jointHalt = rival;
  const before = JSON.parse(JSON.stringify(state));
  seedRng(seed);
  try {
    await withGood(good, () => jointHaltEvent(state));
  } finally {
    unseedRng();
  }
  return { state, rival, before, was: before.rivals[2] };
}

/* 那一次 jointHaltEvent 之後時間線最後一項 */
const lastTl = (run) => run.state.timeline[run.state.timeline.length - 1];

describe('K3 轉了、是真的', () => {
  test('轉鑰匙叫停對手、通報屬實：對手能力、激進度、安全債下降，安全投入上升並記仇，信任加分、履約扣分', async () => {
    const seed = await findSeed(async (seed) => (await press(seed, true)).state.haltReal === true);
    const { state, rival, before, was } = await press(seed, true);
    const drop = was.cap - rival.cap;
    assert.ok(drop >= 8 && drop <= 16, `能力扣了 ${drop}`);
    assert.equal(rival.care, was.care * 1.35);
    assert.equal(rival.agg, was.agg * 0.88);
    assert.equal(rival.debt, was.debt * 0.30);
    assert.equal(rival.risk, 0);
    assert.equal(rival.hostile, true, '被轉的那一家沒有記仇');
    assert.equal(state.pact, before.pact - 7);
    assert.equal(state.trust, before.trust + 8);
    assert.equal(state.haltCount, 1);
    assert.deepEqual(state.haltWho, [rival.key]);
    assert.equal(state.haltAsked, before.turn);
    assert.equal(state.jointHalt, null);
    assert.ok(!rival.pendingDoom, '轉了鑰匙還是終局');
    assert.equal(state.timeline.length, before.timeline.length + 1);
    assert.equal(lastTl({ state }).kind, 'historic');
  });
});

describe('K4 轉了、是誤判', () => {
  test('轉鑰匙叫停對手、通報是誤判：對手只降能力並記仇，信任與履約都扣分，時間線寫的跟通報屬實時不同', async () => {
    const seed = await findSeed(async (seed) => (await press(seed, true)).state.haltReal === false);
    const real = await press(await findSeed(async (seed) => (await press(seed, true)).state.haltReal === true), true);
    const { state, rival, before, was } = await press(seed, true);
    const drop = was.cap - rival.cap;
    assert.ok(drop >= 8 && drop <= 16, `能力扣了 ${drop}`);
    assert.equal(rival.care, was.care, '誤判也拉高了安全投入');
    assert.equal(rival.agg, was.agg, '誤判也壓低了激進度');
    assert.equal(rival.debt, was.debt, '誤判也清了安全債');
    assert.equal(rival.hostile, true, '被轉的那一家沒有記仇');
    assert.equal(state.trust, before.trust - 6);
    assert.equal(state.pact, before.pact - 7);
    assert.equal(state.haltCount, 1);
    assert.equal(state.timeline.length, before.timeline.length + 1);
    assert.notEqual(lastTl({ state }).text, lastTl(real).text, '誤判跟真的時間線同一句');
  });
});

describe('K5 不轉', () => {
  const held = (real) => async (seed) => {
    const run = await press(seed, false);
    return run.state.haltReal === real && run.state.haltAsked > 0 && !run.state.haltCount;
  };

  test('不轉鑰匙：通報屬實的局這一季以 RIVAL_DOOM 收場，誤判的局什麼都沒發生，兩種都算送過一次通報', async () => {
    const real = await press(await findSeed(held(true)), false);
    assert.equal(real.rival.pendingDoom, true, '不轉、通報是真的，卻沒有排終局');
    assert.equal(checkEnd(real.state)[0], 'RIVAL_DOOM');
    const miss = await press(await findSeed(held(false)), false);
    assert.ok(!miss.rival.pendingDoom, '不轉、通報是誤判，卻排了終局');
    assert.equal(miss.rival.cap, miss.was.cap);
    assert.equal(miss.state.pact, miss.before.pact);
    assert.deepEqual(miss.state.haltWho, []);
    for (const run of [real, miss]) {
      assert.equal(run.state.haltAsked, run.before.turn);
      assert.equal(run.state.timeline.length, run.before.timeline.length + 1);
      assert.equal(lastTl(run).kind, run === real ? 'crimson' : 'historic');
      assert.deepEqual(run.state.log.slice(run.before.log.length), [], '不轉之後「這一季的後續」多印了字');
    }
  });
});

describe('K6 一場一次與用過之後', () => {
  /* 轉過一次之後，嚴重也不再送通報 */
  const once = async () => {
    const seed = await findSeed(async (seed) => (await press(seed, true)).state.haltReal === true);
    const { state, rival } = await press(seed, true);
    rival.risk = 100;
    assert.equal(haltAlert(state, rival, true), false, '送過之後又送了一次');
  };

  /* 自動暫停：履約 100 一定停下，不推 haltWho、不加 haltCount、不記時間線；履約 0 沒中那一擲什麼都不動 */
  const auto = async () => {
    const state = await signedState({ pact: 100, haltAsked: 12 });
    const rival = state.rivals[0];
    Object.assign(rival, { cap: 75, risk: 90, debt: 40 });
    const before = JSON.parse(JSON.stringify(state));
    seedRng(1);
    let stopped;
    try {
      stopped = haltAuto(state, rival);
    } finally {
      unseedRng();
    }
    assert.equal(stopped, true, '履約 100 沒有停下');
    const drop = before.rivals[0].cap - rival.cap;
    assert.ok(drop >= 8 && drop <= 16, `能力扣了 ${drop}`);
    assert.equal(rival.care, before.rivals[0].care * 1.35);
    assert.equal(state.pact, 93);
    assert.deepEqual(state.haltWho, before.haltWho, '自動暫停推了 haltWho');
    assert.equal(state.haltCount || 0, before.haltCount || 0, '自動暫停加了 haltCount');
    assert.equal(state.timeline.length, before.timeline.length, '自動暫停記了時間線');

    const idle = async () => {
      const probe = await signedState({ pact: 0, haltAsked: 12 });
      return { probe, was: JSON.stringify(probe) };
    };
    const seed = await findSeed(async (seed) => {
      const { probe } = await idle();
      seedRng(seed);
      try {
        return haltAuto(probe, probe.rivals[0]) === false;
      } finally {
        unseedRng();
      }
    });
    const { probe, was } = await idle();
    seedRng(seed);
    try {
      assert.equal(haltAuto(probe, probe.rivals[0]), false);
    } finally {
      unseedRng();
    }
    assert.equal(JSON.stringify(probe), was, '沒停下也動了 state');
  };

  /*
   * 沒簽約的局：嚴重那一擲直接是終局，不抽自動暫停的亂數。同一個種子：沒簽約那一份在嚴重之後一顆都不抽；
   * 簽約、送過、履約 100 那一份停下時抽三顆（那一擲、能力、監管）
   */
  const unsigned = async () => {
    const run = async (seed, united) => {
      const state = await makeState({ turn: 30, pact: 100, haltAsked: 12 });
      state.united = united;
      state.news = [];
      const rival = state.rivals[0];
      Object.assign(rival, { cap: 80, align: 10, debt: 60 });
      for (const other of state.rivals) other.alive = other === rival;
      seedRng(seed);
      try {
        tickRivals(state);
        return { rival, next: rand() };
      } finally {
        unseedRng();
      }
    };
    const seed = await findSeed(async (seed) => (await run(seed, false)).rival.pendingDoom === true);
    const plain = await run(seed, false);
    const signed = await run(seed, true);
    assert.ok(!signed.rival.pendingDoom, `種子 ${seed}：簽約那一份沒有被自動停下，比不出差別`);
    seedRng(seed);
    const stream = Array.from({ length: 64 }, () => rand());
    unseedRng();
    const at = stream.indexOf(plain.next);
    assert.ok(at > 0, '沒簽約那一份之後的下一顆不在前 64 顆裡');
    assert.equal(stream.indexOf(signed.next) - at, 3, '沒簽約那一份抽了自動暫停的亂數');
  };

  test('第 41 條的通報一場只送一次，轉過鑰匙之後，對手再嚴重也不再送', async () => {
    await once();
  });

  test('通報用過之後，自動暫停照樣降對手的能力，但不算你轉了鑰匙、不記時間線；沒停下時什麼都不動', async () => {
    await auto();
  });

  test('沒簽約的局，對手的嚴重事故直接是終局，不抽自動暫停的亂數', async () => {
    await unsigned();
  });
});

describe('K7 監測格', () => {
  /* 一家對手在完整儀表板上的那一列 */
  const rowOf = (lines, rival) => lines.find((line) => strip(line).includes(rival.name));
  /* 每一行都不超過 screenW */
  const fits = (lines, where) => {
    for (const line of lines) assert.ok(displayWidth(strip(line)) <= U.screenW, `${where} 超寬：${strip(line)}`);
  };

  /* 簽約中每一家活著的對手列印「監測 」接風險等級的字與它的顏色，不印數字；44 與 96 欄不超寬 */
  const signedRows = async () => {
    for (const [risk, want] of [[0, '穩定'], [14.9, '穩定'], [15, '可控'], [49.9, '緊繃'], [84, '失控邊緣']]) {
      const state = await signedState();
      for (const rival of state.rivals) rival.risk = risk;
      const [tint, word] = riskWord(risk);
      assert.equal(word, want, '風險 ' + risk + ' 的字');
      for (const rival of state.rivals) {
        assert.equal(strip(monitorCell(state, rival)), '監測 ' + want, '風險 ' + risk);
        assert.ok(monitorCell(state, rival).includes(tint + word), '風險 ' + risk + ' 的字前面不是它的顏色');
      }
      await atSize(98, 50, () => {
        const lines = header(state);
        for (const rival of state.rivals) {
          const row = rowOf(lines, rival);
          assert.ok(row && row.includes(tint + word) && strip(row).includes('監測 ' + want),
            `風險 ${risk}：${rival.name} 那一列沒有監測格：${row && strip(row)}`);
        }
      });
      for (const cols of [46, 98]) await atSize(cols, 50, () => fits(header(state), cols + ' 欄儀表板'));
    }
  };

  /* 沒簽約或解散的那一列沒有監測格；對手頁每一家活著的多一行 */
  const otherRows = async () => {
    const plain = await makeState({ turn: 30 });
    const signed = await signedState();
    signed.rivals[3].alive = false;
    await atSize(98, 50, () => {
      assert.ok(!header(plain).some((line) => strip(line).includes('監測 ')), '沒簽約也印了監測格');
      const lines = header(signed);
      assert.ok(!strip(rowOf(lines, signed.rivals[3])).includes('監測 '), '解散的那一列印了監測格');
      assert.equal(monitorCell(plain, plain.rivals[0]), '');
      assert.equal(monitorCell(signed, signed.rivals[3]), '');
    });
    for (const cols of [46, 98]) {
      await atSize(cols, 50, () => {
        const count = (state) => rivalPages(state).flat().filter((line) => strip(line).trim().startsWith('監測 ')).length;
        assert.equal(count(plain), 0, cols + ' 欄：沒簽約的對手頁印了監測格');
        assert.equal(count(signed), 3, cols + ' 欄：簽約中三家活著，對手頁要多三行');
        fits(rivalPages(signed).flat(), cols + ' 欄對手頁');
      });
    }
  };

  test('簽約中還在的對手，儀表板那一行印風險等級的字與它的顏色，寬窄兩種版面都不超寬', async () => {
    await signedRows();
  });

  test('沒簽約的局與已解散的對手沒有監測格，對手頁上簽約中還在的對手各多一行', async () => {
    await otherRows();
  });
});

describe('K8 五頁組頁', () => {
  /* 不到三個字的那幾行：每一行去掉縮排與新聞的「· 」；空行不算 */
  const shortRows = (lines) => lines.map((line) => strip(line).trim().replace(/^· /, ''))
    .filter((row) => row && Array.from(row).length < 3);
  /* 每一段（空的不算）照 width 折完的最後一行 */
  const lastRows = (texts, width) => texts.filter(Boolean).map((text) => U.wrap(text, width).pop());
  const KICKER = '歷史級抉擇 · ';

  /*
   * 抉擇頁、轉了之後兩種、不轉之後兩種：不寫 state、不抽亂數；兩項是 turn／hold、第一項 good；
   * 框照轉不轉與通報真假分（為什麼寫在檔頭 K8）、kicker 是「歷史級抉擇 · 」開頭而且 ≤ 30 欄
   */
  const pure = async () => {
    const state = await signedState();
    const rival = state.rivals[2];
    const press = (real) => haltPressPage(state, rival, { drop: 12.3, rg: 5, real });
    const calls = [
      ['haltAskPage', () => haltAskPage(state, rival).story()],
      ['haltPressPage 真', () => eventLines(press(true), state, {}, true)],
      ['haltPressPage 誤判', () => eventLines(press(false), state, {}, true)],
      ['haltHoldPage 真', () => eventLines(haltHoldPage(rival, true), state, {}, true)],
      ['haltHoldPage 誤判', () => eventLines(haltHoldPage(rival, false), state, {}, true)],
    ];
    for (const [name, fn] of calls) assert.deepEqual(await measure(state, fn), { same: true, drew: false }, name);
    const page = haltAskPage(state, rival);
    assert.deepEqual(page.items.map((it) => it.value), ['turn', 'hold']);
    assert.equal(page.items[0].good, true);
    assert.deepEqual([page.allowQuit, page.confirm], [false, 'number']);
    assert.notDeepEqual(press(true).body, press(false).body, '真的與誤判兩頁的內文一樣');
    assert.notDeepEqual(haltHoldPage(rival, true).body, haltHoldPage(rival, false).body, '不轉的兩種頁內文一樣');
    /* 框：抉擇頁的標題在金框裡；轉了真的金框、轉了誤判深紅框；不轉真的深紅框、不轉誤判不帶框 */
    const story = page.story().map(strip);
    assert.ok(story[3].trim().startsWith('╔') && story[4].includes('★  '), '抉擇頁的標題不在金框裡');
    const frames = [press(true), press(false), haltHoldPage(rival, true), haltHoldPage(rival, false)]
      .map((one) => [!!one.gold, !!one.crimson]);
    assert.deepEqual(frames, [[true, false], [false, true], [false, true], [false, false]]);
    const kickers = [story[1].trim().replace(/^◆ /, '')].concat(
      [press(true), press(false), haltHoldPage(rival, true), haltHoldPage(rival, false)].map((one) => one.kicker));
    for (const kicker of kickers) {
      assert.ok(kicker.startsWith(KICKER) && kicker.length > KICKER.length, `kicker 不是「${KICKER}副標」：${kicker}`);
      assert.ok(displayWidth(kicker) <= 30, `kicker ${displayWidth(kicker)} 欄：${kicker}`);
    }
  };

  /* 四家短名各畫一次：44 與 96 欄不超寬、每一段折完末行至少三個字；自動暫停那一則接全名不超過 84 欄 */
  const drawn = async () => {
    const state = await signedState();
    for (const rival of state.rivals) {
      const short = rival.name.split(' ')[0];
      for (const cols of [46, 98]) {
        await atSize(cols, 30, () => {
          const page = haltAskPage(state, rival);
          const story = page.story();
          const results = [true, false].flatMap((real) =>
            [haltPressPage(state, rival, { drop: 15.9, rg: 7, real }), haltHoldPage(rival, real)]);
          const pages = results.map((one) => eventLines(one, state, {}, true));
          const menus = [0, 1].map((at) => menuLines({ ...page, back: async () => {} }, page.items, at));
          const news = newsRows(C.gray + rival.name + ' ' + HALT_AUTO_NEWS + C.reset, U.screenW - 8);
          const where = `${rival.key} · ${cols} 欄`;
          assert.ok(story.some((line) => line.includes(short)), where + '：抉擇頁沒有那一家的短名');
          /* 短名可能被折行切成兩行：整頁接起來、拿掉空白再找 */
          const joined = (one) => one.map(strip).join('').replace(/\s+/g, '');
          for (const one of pages) assert.ok(joined(one).includes(short.replace(/\s+/g, '')), where + '：結果頁沒有短名');
          for (const line of [story, ...pages, ...menus, news].flat()) {
            assert.ok(displayWidth(strip(line)) <= U.screenW, `${where} 超寬：${strip(line)}`);
          }
          if (cols !== 46) return;
          /* 抉擇頁金框之後的內文（灰字考據不算）與新聞每一行；results 四個結果頁內文，與轉了那兩頁效果行帶 pressText 兩句的第三、四行 */
          const body = story.slice(7).filter((line) => !line.includes(C.gray));
          assert.deepEqual(shortRows([...body, ...news]), [], where + '：折完末行不到三個字');
          for (const one of results) {
            assert.deepEqual(shortRows(lastRows([...one.body, ...(one.fx || []).slice(2)], U.screenW - 6)), [],
              where + '：結果頁折完末行不到三個字');
          }
        });
      }
      const whole = rival.name + ' ' + HALT_AUTO_NEWS;
      assert.ok(displayWidth(whole) <= 84, `自動暫停那一則接 ${rival.name} 是 ${displayWidth(whole)} 欄`);
    }
    assert.ok(HALT_AUTO_NEWS.endsWith('。'), '自動暫停那一則沒有以「。」收尾');
  };

  test('第 41 條的抉擇頁與四種結果頁只讀 state、不抽亂數，框照結果分，kicker 都以「歷史級抉擇」開頭', async () => {
    await pure();
  });

  test('第 41 條的五頁與自動暫停那則新聞，代進四家的名字都不超寬，每一段折行後最後一行至少三個字', async () => {
    await drawn();
  });
});

describe('K9 結局評語', () => {
  test('UNITED：轉了而且是真的才印「那個按鈕被按下過」；轉了是誤判不是那一句', async () => {
    /* 另開一個不帶 --sim 的行程收結局頁：AUTO 下 out() 是空操作 */
    const MARK = '@@joint-halt@@';
    const child = [
      'const H = await import(' + JSON.stringify(new URL('../helpers.mjs', import.meta.url).href) + ');',
      "const T = await H.load('term.mjs');",
      "await H.load('registry.mjs');",
      "const { showEnding } = await H.load('endings.mjs');",
      'T.setNoPause(true);',
      'const said = [];',
      'for (const real of [true, false]) {',
      '  const state = await H.makeState({ united: true, haltCount: 1, haltReal: real, turn: 46 });',
      '  const prev = T.capBegin();',
      "  await showEnding(state, 'UNITED');",
      "  said.push(T.capEnd(prev).join(' '));",
      '}',
      'console.log(' + JSON.stringify(MARK) + ' + JSON.stringify(said));',
    ].join('\n');
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', child],
      { env: { ...process.env, COLS: '98', ROWS: '40' }, maxBuffer: 8 << 20 });
    const [real, miss] = JSON.parse(stdout.split(MARK)[1]).map(strip);
    assert.ok(real.includes('那個按鈕被按下過'), '轉了、是真的，評語不是那一句');
    assert.ok(!miss.includes('那個按鈕被按下過'), '轉了、是誤判，評語還是「那個按鈕被按下過」');
  });
});

/*
 * 照遊戲一季的順序走一次：紅隊演練排了對方那一份（直接擺 selfHalt）、tickRivals 擲到 Heliacal 排它的通報、
 * pactTick 照履約度扣（履約 5 扣到 8 以下公約就失效，60 照舊），再演兩頁（jointHaltEvent、selfHaltEvent）。
 * 只留 Heliacal 一家活著，能力 80、對齊 10、安全債 60：災難那一擲中了就嚴重。
 * 回傳兩頁演之前那一刻的 state 複本（before）、演完的 state、被排的那一家、排了沒有、兩頁有沒有抽亂數
 */
async function haltQuarter(seed, pact) {
  const state = await signedState({ pact });
  state.news = [];
  state.selfHalt = true;
  const rival = state.rivals[0];
  Object.assign(rival, { cap: 80, align: 10, debt: 60 });
  for (const other of state.rivals) other.alive = other === rival;
  seedRng(seed);
  try {
    tickRivals(state);
    pactTick(state);
  } finally {
    unseedRng();
  }
  const before = JSON.parse(JSON.stringify(state));
  const { drew } = await measure(state, async () => {
    await jointHaltEvent(state);
    await selfHaltEvent(state);
  });
  return { state, before, rival, drew, scheduled: before.jointHalt !== null && before.jointHalt.key === rival.key };
}

describe('K10 公約失效那一季', () => {
  test('排了通報、同一季公約失效：兩頁都不演、不抽亂數、不記送過；公約還在照演', async () => {
    const seed = await findSeed(async (seed) => {
      const run = await haltQuarter(seed, 5);
      return run.scheduled && run.before.united === false;
    });
    const gone = await haltQuarter(seed, 5);
    assert.equal(gone.state.haltAsked, 0,
      `種子 ${seed}：公約失效那一季，聯合監測的通報記了送過（haltAsked ${gone.state.haltAsked}）：那一頁不該演、這一場的那一次不該用掉`);
    assert.equal(gone.state.selfAsked, 0,
      `種子 ${seed}：公約失效那一季，對方的通報記了送過（selfAsked ${gone.state.selfAsked}）：那一頁不該演、這一場的那一次不該用掉`);
    assert.equal(gone.drew, false, `種子 ${seed}：公約失效那一季，兩頁沒演卻抽了亂數`);
    assert.ok(!gone.rival.pendingDoom, `種子 ${seed}：被排了通報的那一家，公約失效那一季走到了終局`);
    assert.equal(JSON.stringify(gone.state), JSON.stringify({ ...gone.before, jointHalt: null, selfHalt: false }),
      `種子 ${seed}：公約失效那一季兩頁沒演，除了清掉 jointHalt 與 selfHalt 還動了別的（那一家、履約或時間線）`);
    const kept = await haltQuarter(seed, 60);
    assert.ok(kept.scheduled && kept.before.united === true, `種子 ${seed}：履約 60 那一份沒排到通報、或公約也失效了，比不出差別`);
    assert.equal(kept.state.haltAsked, kept.state.turn, `種子 ${seed}：公約還在，聯合監測的通報沒演（haltAsked ${kept.state.haltAsked}）`);
    assert.equal(kept.state.selfAsked, kept.state.turn, `種子 ${seed}：公約還在，對方的通報沒演（selfAsked ${kept.state.selfAsked}）`);
  });
});
