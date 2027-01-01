import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, fixTerm, makeState as makeBare, srcFiles } from '../helpers.mjs';

/*
 * 結算句的安全債印實際減掉的量。扣款是 state.debt = Math.max(0, state.debt - N)，扣之前不夠減時
 * 實際減掉的比 N 少；安全債那一段印的是扣之前減扣之後，不是 N。
 *
 *   共用函式  debtDropText(扣之前, 扣之後)：實際減掉不到 1 回傳空字串，1 以上「安全債 -」接一位小數（整數不帶小數點）
 *   每一處    二十六處加紅隊演練那一行，各演三列：安全債高於 N（紅隊 50、其餘 30）、3.65、0。
 *             安全債那一段：高於 N 是「安全債 -N」、3.65 是「安全債 -3.7」、0 那一段連同它的分隔符一起不印
 *             （紅隊那一行換成「沒找到新問題，但紅隊主管不敢說真的沒有」）。其餘照原字，例外兩種：
 *             Sanjay 那一則董事會信心前面的「、」換成「　／　」（另起一行）；
 *             Asante、Boateng、Ismail、Kerr、Marchetti 五則與資料集稽核那一則（fate.mjs 的 gift_dataset_audit）
 *             的結算句由 measuredLedger 量（events.mjs）：
 *             照施加的順序印、補上原字漏的欄，0 那一列印「安全債 ＋ LEDGER_ZERO.floor」；
 *             對齊在解說頁演過之後才印（第一份文件那一則的對齊也由 measuredLedger 量），印對齊的那幾則狀態帶 alignSeen。
 *             行裡從狀態算的數（對齊、能力、算力、人才、資金）用同一局前後的狀態差算；每一列另斷言跑完的安全債
 *             等於 max(0, 扣之前 − N)
 *   通用效果行 events.mjs 的 effect() 的帳與公約的 landedLine 也接 debtDropText：安全債 30、3.65、1、0.95、0.4、0
 *             整行比（不到 1 那一段連同「、」一起不印；已經是 0 時 effect() 印「安全債 ＋ LEDGER_ZERO.floor」、
 *             landedLine 不印；effect() 加安全債的那一邊照印）；另一條在同一組扣之前（含 1.05、0.95 這種落在半格
 *             或門檻邊上的）比 effect()、landedLine 與 debtDropText 印出來的那一段相同
 *   掃描      src/ 字串內容裡沒有寫死的「安全債 -數字」；每季的費率說明與 --audit 的時間線樣本除外
 *
 * 整檔的狀態都演過風險揭露頁（makeState 預設 riskSeen: true）：這一檔量的是減掉多少，
 * 揭露頁之前不印安全債是 debt-before-reveal 的事。
 * 暫停關掉（setNoPause(true)）：內文頁一次畫完就返回，選項頁照樣等鍵。
 * 這一檔不能 enableAuto()：要收畫面（AUTO 下 out() 是空操作），也要從外面按數字鍵挑選項。
 */

const U = await import('../../src/core/util.mjs');
const { round1, seedRng, strip, unseedRng, usd } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { debtDropText } = await import('../../src/derive.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { checkSafetyChain } = await import('../../src/safety.mjs');
const { rollPlayerIncident } = await import('../../src/economy.mjs');
const { oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { HISTORICS, dawnContactEvent, opaquePlanEvent } = await import('../../src/historics/historics-1.mjs');
const { MINOR_EXTRA2 } = await import('../../src/events/event-pack-2.mjs');
const { LEGENDS_EXTRA } = await import('../../src/legends/legends-extra.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { DEAN_FOLLOWUPS, REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { ACCORD_STAGES, PACT_EVENTS } = await import('../../src/storylines/accord.mjs');
const { LEDGER_ZERO, effect } = await import('../../src/events.mjs');
const { GIFT_CHAINS, GIFT_FOLLOWUPS } = await import('../../src/storylines/fate.mjs');
const { openSourceEvent } = await import('../../src/storylines/opensource.mjs');
const { checkLegend, reidReady } = await import('../../src/storylines/reid.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');

T.setNoPause(true);
fixTerm(98, 44);
U.syncW();

/* 演過風險揭露頁的狀態（見檔頭） */
const makeState = (over = {}) => makeBare({ riskSeen: true, ...over });

/* 三列的安全債：高於每一處的 N（最大的是 22）、介於 1 與最小的 N（4）之間、0 */
const DEBTS = [30, 3.65, 0];
const LF = String.fromCharCode(10);
const ARROW = '　→　';
const SPLIT = '　／　';
const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const byId = (pool, id) => pool.find((item) => item.id === id);
/** state.log 裡以 head 開頭的那一行（去色碼） */
const logLine = (state, head) => state.log.map(strip).find((line) => line.startsWith(head));
/** 畫面上（去色碼、去行首空白）符合 hit 的那一行 */
const pageLine = (lines, hit) => lines.map((line) => line.trimStart()).find(hit);

/** 固定種子跑 fn，跑完（成功或丟例外）都把種子拿掉 */
async function seeded(seed, fn) {
  seedRng(seed);
  try { return await fn(); } finally { unseedRng(); }
}

/** 跑一個沒有選項頁的入口，收它畫的每一行（去色碼） */
async function capture(fn) {
  T.capBegin();
  try {
    await fn();
  } catch (err) {
    T.capEnd(null);
    throw err;
  }
  return T.capEnd(null).map(strip);
}

/**
 * 跑一個可能停在抉擇頁的入口（照 origin-hangzhou.test.mjs 的按法）：起它、收畫面；停在選項頁就按 1，直到跑完。
 * 回傳畫的每一行（去色碼）；沒有停下來就是整段照畫。
 */
async function pressThrough(entry) {
  let done = false;
  let error;
  T.capBegin();
  const pending = Promise.resolve().then(entry).catch((err) => { error = err; }).finally(() => { done = true; });
  let lines = [];
  try {
    for (let i = 0; i < 400 && !done; i++) {
      await tick();
      if (!done && listening()) process.stdin.emit('keypress', '1', { name: '1' });
    }
    await pending;
  } finally {
    lines = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  assert.equal(error, undefined, String(error && error.stack));
  return lines;
}

/**
 * 跑一個有選項頁的入口：等到選項頁掛上監聽，從那一幀找到 labels 其中一項讀編號按下去，跑完。
 * 入口沒停在選項頁就跑完了（被機率閘掉）回傳 null。回傳按下去的那一列與按下去之後畫的每一行（去色碼）。
 */
async function choose(entry, labels) {
  let done = false;
  T.capBegin();
  const pending = Promise.resolve().then(entry).then(() => { done = true; });
  for (let i = 0; i < 400 && !listening() && !done; i++) await tick();
  const menu = T.capEnd(null).map(strip);
  if (!listening()) { await pending; return null; }
  const row = menu.find((line) => /(\d+)\.\s/.test(line) && labels.some((label) => line.includes(label)));
  let after = [];
  T.capBegin();
  try {
    assert.ok(row, '選項頁上沒有「' + labels.join('」「') + '」，探針壞了');
    const key = row.match(/(\d+)\.\s/)[1];
    process.stdin.emit('keypress', key, { name: key });
    await pending;
  } finally {
    after = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  return { row, after };
}

/** 找第一個讓 play 演到那一支（回傳不是 null）的種子，回傳那一局的結果；上限內找不到就失敗 */
async function firstSeed(name, play) {
  for (let seed = 1; seed <= 300; seed++) {
    const got = await seeded(seed, play);
    if (got) return got;
  }
  return assert.fail(name + '：三百個種子都沒有演到，這一條測不出東西');
}

/**
 * 三列各演一次：play(debt) 回傳 { line, after, ... }（after 是跑完的安全債），
 * want(那一局) 回傳三列各自該印的整行，n 是那一處寫的扣款數。
 */
async function threeRows(n, play, want, debts = DEBTS) {
  for (const [at, debt] of debts.entries()) {
    const got = await play(debt);
    assert.equal(got.line, want(got)[at], `安全債 ${debt}`);
    assert.equal(got.after, Math.max(0, debt - n), `安全債 ${debt}：跑完是 ${got.after}`);
  }
}

/** 直接跑一支 fx：固定種子、記下前後的狀態，pickLine 從回傳值挑那一行 */
async function runFx(fx, over, pickLine) {
  const state = await makeState(over);
  const was = { align: state.align, cap: state.cap, compute: state.compute, talent: state.talent };
  const out = await seeded(1, () => fx(state, {}));
  return {
    line: strip(pickLine(out)), after: state.debt,
    align: round1(state.align - was.align), cap: round1(state.cap - was.cap),
    drop: round1(was.cap - state.cap), compute: state.compute - was.compute,
    talent: round1(Math.min(100, state.talent) - was.talent),
  };
}
const first = (out) => out[0];
const second = (out) => out[1];
const whole = (out) => out;

describe('結算句的安全債印實際減掉的量', () => {
  test('debtDropText：實際減掉不到 1 回傳空字串，1 以上「安全債 -」接一位小數、整數不帶小數點', () => {
    for (const [was, now, want] of [
      [30, 22, '安全債 -8'], [50, 24.36, '安全債 -25.6'], [3.65, 0, '安全債 -3.7'], [1, 0, '安全債 -1'],
      [0.95, 0, ''], [0.4, 0, ''], [0.04, 0, ''], [0, 0, ''], [12, 12, ''],
    ]) {
      assert.equal(debtDropText(was, now), want, `(${was}, ${now})`);
    }
  });

  /* 紅隊演練是 actions.mjs 的 redteam */
  test('紅隊演練的結算句印實際減掉的安全債與對齊的增加；安全債減不到 1 時改印沒找到新問題', async () => {
    const redteam = byId(ACTIONS, 'redteam');
    await threeRows(32, async (debt) => {
      const state = await makeState({ talent: 100, debt, money: 1e9 });
      state.log = [];
      const align = state.align;
      await seeded(1, () => redteam.run(state));
      const lift = round1(state.align - align);
      assert.ok(lift > 0, `安全債 ${debt}：對齊沒有動，這一條測不到行尾`);
      return { line: logLine(state, '▸ 紅隊演練'), after: state.debt, lift };
    }, ({ lift }) => [
      '▸ 紅隊演練：安全債 -32，對齊 +' + lift,
      '▸ 紅隊演練：安全債 -3.7，對齊 +' + lift,
      '▸ 紅隊演練：沒找到新問題，但紅隊主管不敢說真的沒有，對齊 +' + lift,
    ], [50, 3.65, 0]);
  });

  test('對齊研究（actions.mjs）', async () => {
    const align = byId(ACTIONS, 'align');
    await threeRows(6, async (debt) => {
      const state = await makeState({ debt });
      state.log = [];
      const was = state.align;
      await seeded(1, () => align.run(state));
      return { line: logLine(state, '▸ 對齊研究'), after: state.debt, x: round1(state.align - was) };
    }, ({ x }) => [
      '▸ 對齊研究：對齊 +' + x + '，安全債 -6',
      '▸ 對齊研究：對齊 +' + x + '，安全債 -3.7',
      '▸ 對齊研究：對齊 +' + x,
    ]);
  });

  test('安全研究第 1、3、4、5、6 階（safety.mjs）：時間線那一筆的「　→　」之後', async () => {
    const STAGES = [
      [1, 8, ['對齊提升、安全債 -8、人才 +3', '對齊提升、安全債 -3.7、人才 +3', '對齊提升、人才 +3']],
      [3, 10, ['對齊顯著提升、安全債 -10', '對齊顯著提升、安全債 -3.7', '對齊顯著提升']],
      [4, 18, ['安全債 -18、對齊提升', '安全債 -3.7、對齊提升', '對齊提升']],
      [5, 16, ['對齊大幅提升、安全債 -16、公眾信任 +8', '對齊大幅提升、安全債 -3.7、公眾信任 +8', '對齊大幅提升、公眾信任 +8']],
      [6, 22, ['對齊大幅提升、安全債 -22、公眾信任 +12、民意 +8', '對齊大幅提升、安全債 -3.7、公眾信任 +12、民意 +8',
        '對齊大幅提升、公眾信任 +12、民意 +8']],
    ];
    for (const [stage, n, rows] of STAGES) {
      await threeRows(n, async (debt) => {
        const state = await makeState({ safetyTech: stage - 1, alignInvest: 50, debt });
        await seeded(1, () => capture(() => checkSafetyChain(state)));
        assert.equal(state.safetyTech, stage, `第 ${stage} 階沒有演到`);
        const note = state.timeline.at(-1).note;
        return { line: note.slice(note.indexOf(ARROW) + ARROW.length), after: state.debt };
      }, () => rows);
    }
  });

  test('善意抵銷一次嚴重度 74 以上的事故（economy.mjs）：「回報 · 有人替你擋了一次」那一頁效果行第一行', async () => {
    const HEAD = '一場本來會重創你的事故被提前攔下。';
    await threeRows(14, (debt) => firstSeed('善意抵銷一次嚴重度 74 以上的事故', async () => {
      const state = await makeState({ risk: 100, graceShield: true, debt });
      const lines = await capture(() => rollPlayerIncident(state));
      if (state.graceShield) return null;
      return { line: pageLine(lines, (line) => line.startsWith(HEAD)), after: state.debt };
    }), () => [HEAD + '安全債 -14、公眾信任 -4', HEAD + '安全債 -3.7、公眾信任 -4', HEAD + '公眾信任 -4']);
  });

  test('按住發表會（oracle.mjs）：延後發表或再等一個世代，行尾的董事會信心跟著選的那一項', async () => {
    await threeRows(12, (debt) => seeded(1, async () => {
      const state = await makeState({ cap: 60, compute: 90, money: 5e9, turn: 30, debt });
      for (const rival of state.rivals) rival.cap = 30;
      state.log = [];
      const was = state.align;
      const got = await choose(() => oracleEvent(state), ['延後發表，先把對齊補上', '再等一個世代']);
      assert.ok(got, `安全債 ${debt}：神諭沒有停在選項頁`);
      const board = got.row.includes('再等一個世代') ? 10 : 16;
      return { line: logLine(state, '▸ 你按住了發表會'), after: state.debt, x: round1(state.align - was), board };
    }), ({ x, board }) => [
      '▸ 你按住了發表會：對齊 +' + x + '、安全債 -12、董事會信心 -' + board + '、公眾信任 +4',
      '▸ 你按住了發表會：對齊 +' + x + '、安全債 -3.7、董事會信心 -' + board + '、公眾信任 +4',
      '▸ 你按住了發表會：對齊 +' + x + '、安全債 ' + LEDGER_ZERO.floor + '、董事會信心 -' + board + '、公眾信任 +4',
    ]);
  });

  test('它請求停止（historics-1.mjs 的 itAsked）', async () => {
    const { fx } = byId(HISTORICS, 'itAsked');
    await threeRows(14, (debt) => runFx(fx, { debt }, first), ({ align }) => [
      '對齊 +' + align + '、安全債 -14、公眾信任 +14、人才 +10',
      '對齊 +' + align + '、安全債 -3.7、公眾信任 +14、人才 +10',
      '對齊 +' + align + '、公眾信任 +14、人才 +10',
    ]);
  });

  test('第三代資料・建立來源過濾（event-pack-2.mjs 的 data_collapse 第二項）', async () => {
    const { fx } = byId(MINOR_EXTRA2, 'data_collapse').opts[1];
    await threeRows(5, (debt) => runFx(fx, { debt }, whole), () => [
      '資金 -$10M、安全債 -5、公眾信任 +5、人才 +2',
      '資金 -$10M、安全債 -3.7、公眾信任 +5、人才 +2',
      '資金 -$10M、公眾信任 +5、人才 +2',
    ]);
  });

  test('看不懂的方案・公開（historics-1.mjs）：結果頁含「公眾信任 +15」那一行', async () => {
    await threeRows(10, (debt) => firstSeed('看不懂的方案', async () => {
      const state = await makeState({ cap: 60, compute: 90, money: 5e9, turn: 30, debt });
      state.seen.opaquePlanSeed = 1;
      const was = state.align;
      const got = await choose(() => opaquePlanEvent(state), ['不執行，把整份方案公開']);
      if (!got) return null;
      return { line: pageLine(got.after, (line) => line.includes('公眾信任 +15')), after: state.debt,
               x: round1(state.align - was) };
    }), ({ x }) => [
      '對齊 +' + x + '、安全債 -10、公眾信任 +15、民意 +7',
      '對齊 +' + x + '、安全債 -3.7、公眾信任 +15、民意 +7',
      '對齊 +' + x + '、公眾信任 +15、民意 +7',
    ]);
  });

  /** 一場會面：選 label，結果頁含 mark 那一行 */
  const dawnRun = (label, mark) => (debt) => firstSeed('一場會面', async () => {
    const state = await makeState({ cap: 60, compute: 90, money: 5e9, turn: 30, debt });
    state.dawn.revealed = true;
    state.dawn.cap = 40;
    state.seen.dawnContactSeed = 1;
    const was = state.align;
    const got = await choose(() => dawnContactEvent(state), [label]);
    if (!got) return null;
    return { line: pageLine(got.after, (line) => line.includes(mark)), after: state.debt, x: round1(state.align - was) };
  });

  test('一場會面・只交換安全研究（historics-1.mjs）：結果頁含「共管協議 +4」那一行', async () => {
    await threeRows(5, dawnRun('只交換安全研究', '共管協議 +4'), ({ x }) => [
      '對齊 +' + x + '、安全債 -5、共管協議 +4',
      '對齊 +' + x + '、安全債 -3.7、共管協議 +4',
      '對齊 +' + x + '、共管協議 +4',
    ]);
  });

  test('一場會面・全部交換（historics-1.mjs）：結果頁含「共管協議 +8」那一行', async () => {
    await threeRows(10, dawnRun('全部交換', '共管協議 +8'), ({ x }) => [
      '對齊 +' + x + '、安全債 -10、共管協議 +8',
      '對齊 +' + x + '、安全債 -3.7、共管協議 +8',
      '對齊 +' + x + '、共管協議 +8',
    ]);
  });

  test('傳奇 halvorsen（legends-extra.mjs）：回傳陣列第二個元素', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'halvorsen');
    await threeRows(6, (debt) => runFx(fx, { debt }, second), () => [
      '資金 +$50M、安全債 -6、公眾信任 +5',
      '資金 +$50M、安全債 -3.7、公眾信任 +5',
      '資金 +$50M、公眾信任 +5',
    ]);
  });

  test('傳奇 boateng（legends-extra.mjs）', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'boateng');
    await threeRows(20, (debt) => runFx(fx, { debt, alignSeen: true }, first), ({ align }) => [
      '對齊 +' + align + '、安全債 -20、公眾信任 +10、全球監管 +4、董事會信心 +4',
      '對齊 +' + align + '、安全債 -3.7、公眾信任 +10、全球監管 +4、董事會信心 +4',
      '對齊 +' + align + '、安全債 ' + LEDGER_ZERO.floor + '、公眾信任 +10、全球監管 +4、董事會信心 +4',
    ]);
  });

  test('傳奇 ismail（legends-extra.mjs）', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'ismail');
    await threeRows(12, (debt) => runFx(fx, { debt, alignSeen: true }, first), ({ align }) => [
      '對齊 +' + align + '、安全債 -12、人才 +5',
      '對齊 +' + align + '、安全債 -3.7、人才 +5',
      '對齊 +' + align + '、安全債 ' + LEDGER_ZERO.floor + '、人才 +5',
    ]);
  });

  test('傳奇 kerr（legends-extra.mjs）', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'kerr');
    await threeRows(9, (debt) => runFx(fx, { debt, alignSeen: true }, first), ({ cap, align }) => [
      '能力 +' + cap + '、對齊 +' + align + '、安全債 -9',
      '能力 +' + cap + '、對齊 +' + align + '、安全債 -3.7',
      '能力 +' + cap + '、對齊 +' + align + '、安全債 ' + LEDGER_ZERO.floor,
    ]);
  });

  test('傳奇 sokolov（legends-extra.mjs）', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'sokolov');
    await threeRows(4, (debt) => runFx(fx, { debt }, first), ({ cap }) => [
      '能力 +' + cap + '（那個卡了兩季的問題解開了）、安全債 -4',
      '能力 +' + cap + '（那個卡了兩季的問題解開了）、安全債 -3.7',
      '能力 +' + cap + '（那個卡了兩季的問題解開了）',
    ]);
  });

  test('傳奇 marchetti（legends-extra.mjs）', async () => {
    const { fx } = byId(LEGENDS_EXTRA, 'marchetti');
    await threeRows(20, (debt) => runFx(fx, { debt, alignSeen: true }, first), ({ align }) => [
      '對齊 +' + align + '、安全債 -20、公眾信任 +8、董事會信心 +5',
      '對齊 +' + align + '、安全債 -3.7、公眾信任 +8、董事會信心 +5',
      '對齊 +' + align + '、安全債 ' + LEDGER_ZERO.floor + '、公眾信任 +8、董事會信心 +5',
    ]);
  });

  test('傳奇 asante（legends.mjs）', async () => {
    const { fx } = byId(LEGENDS, 'asante');
    await threeRows(8, (debt) => runFx(fx, { debt }, first), () => [
      '算力 +（大幅提升有效利用率）、資金 +$60M、安全債 -8、人才 +4',
      '算力 +（大幅提升有效利用率）、資金 +$60M、安全債 -3.7、人才 +4',
      '算力 +（大幅提升有效利用率）、資金 +$60M、安全債 ' + LEDGER_ZERO.floor + '、人才 +4',
    ]);
  });

  test('Jeff Dean 加入（real-people.mjs 的 jdean）：人才那一段照舊，安全債那一段接在它後面', async () => {
    const { fx } = byId(REAL_LEGENDS, 'jdean');
    await threeRows(18, async (debt) => {
      const got = await runFx(fx, { debt }, first);
      assert.ok(got.talent > 0, `安全債 ${debt}：人才差是 0，這一條測不到人才那一段`);
      return got;
    }, ({ cap, compute, talent }) => [
      '能力 +' + cap + '、算力 +' + compute + '、資金 +$240M、人才 +' + talent + '、安全債 -18',
      '能力 +' + cap + '、算力 +' + compute + '、資金 +$240M、人才 +' + talent + '、安全債 -3.7',
      '能力 +' + cap + '、算力 +' + compute + '、資金 +$240M、人才 +' + talent,
    ]);
  });

  /* 這一則是 real-people.mjs 的 DEAN_FOLLOWUPS 裡鍵是 dean_sanjay 的那一格 */
  test('Sanjay Ghemawat 來當顧問的結算句印實際減掉的安全債、沒有減就不印，董事會信心另起一行', async () => {
    const TAIL = SPLIT + '董事會信心 +8、公眾信任 +5' +
      SPLIT + '每季安全債 -4（他們兩個一起，才是完整的那一套）';
    await threeRows(16, (debt) => runFx(DEAN_FOLLOWUPS.dean_sanjay.fx, { debt }, whole), ({ cap }) => [
      'Sanjay Ghemawat 也來當顧問、人才 +10、能力 +' + cap + '、安全債 -16' + TAIL,
      'Sanjay Ghemawat 也來當顧問、人才 +10、能力 +' + cap + '、安全債 -3.7' + TAIL,
      'Sanjay Ghemawat 也來當顧問、人才 +10、能力 +' + cap + TAIL,
    ]);
  });

  test('全球共管 50 分・查核附件（accord.mjs）', async () => {
    const { fx } = ACCORD_STAGES.find((stage) => stage.at === 50);
    await threeRows(8, (debt) => runFx(fx, { debt }, first), () => [
      '公眾信任 +8、全球監管 +4、安全債 -8、對齊提升',
      '公眾信任 +8、全球監管 +4、安全債 -3.7、對齊提升',
      '公眾信任 +8、全球監管 +4、對齊提升',
    ]);
  });

  test('公約修正案・支持嚴格版（accord.mjs 的 pactAmend 第一項）', async () => {
    const { fx } = byId(PACT_EVENTS, 'pactAmend').opts[0];
    await threeRows(10, (debt) => runFx(fx, { debt }, whole), ({ drop }) => [
      '公約履約 +16、對齊提升、安全債 -10、公眾信任 +8、能力 -' + drop + '、董事會信心 -7',
      '公約履約 +16、對齊提升、安全債 -3.7、公眾信任 +8、能力 -' + drop + '、董事會信心 -7',
      '公約履約 +16、對齊提升、公眾信任 +8、能力 -' + drop + '、董事會信心 -7',
    ]);
  });

  test('評估工具・採用但自建盲測（fate.mjs 的 gift_evaltool 第二項）', async () => {
    const { fx } = byId(GIFT_CHAINS, 'gift_evaltool').opts[1];
    await threeRows(12, (debt) => runFx(fx, { debt }, whole), () => [
      '資金 -$30M、安全債 -12、對齊提升',
      '資金 -$30M、安全債 -3.7、對齊提升',
      '資金 -$30M、對齊提升',
    ]);
  });

  test('資料集稽核結果（fate.mjs 的 gift_dataset_audit）', async () => {
    await threeRows(6, (debt) => runFx(GIFT_FOLLOWUPS.gift_dataset_audit.fx, { debt }, whole), ({ cap }) => [
      '能力 +' + cap + '、公眾信任 +14、全球監管 -3、安全債 -6',
      '能力 +' + cap + '、公眾信任 +14、全球監管 -3、安全債 -3.7',
      '能力 +' + cap + '、公眾信任 +14、全球監管 -3、安全債 ' + LEDGER_ZERO.floor,
    ]);
  });

  /** 開源提案：選 label，state.log 兩個半形空白開頭那一行（去色碼）的「　／　」之前 */
  const openSourceRun = (label) => (debt) => firstSeed('開源提案', async () => {
    const state = await makeState({ osCd: 0, debt });
    state.log = [];
    const was = { align: state.align, money: state.money };
    const got = await choose(() => openSourceEvent(state), [label]);
    if (!got) return null;
    const line = state.log.map(strip).find((one) => one.startsWith('  '));
    return { line: line.slice(2).split(SPLIT)[0], after: state.debt, x: round1(state.align - was.align),
             paid: usd(was.money - state.money) };
  });

  test('開源提案・完整開源權重（opensource.mjs）', async () => {
    await threeRows(12, openSourceRun('完整開源權重'), ({ x }) => [
      '民意 +14、公眾信任 +12、全球監管 -6、對齊 +' + x + '、安全債 -12',
      '民意 +14、公眾信任 +12、全球監管 -6、對齊 +' + x + '、安全債 -3.7',
      '民意 +14、公眾信任 +12、全球監管 -6、對齊 +' + x,
    ]);
  });

  test('開源提案・開放給通過審查的學術機構（opensource.mjs）', async () => {
    await threeRows(7, openSourceRun('開放給通過審查的學術機構'), ({ x, paid }) => [
      '資金 -' + paid + '、民意 +7、公眾信任 +6、對齊 +' + x + '、安全債 -7',
      '資金 -' + paid + '、民意 +7、公眾信任 +6、對齊 +' + x + '、安全債 -3.7',
      '資金 -' + paid + '、民意 +7、公眾信任 +6、對齊 +' + x,
    ]);
  });

  test('瑞德加入（reid.mjs 的 checkLegend，抉擇頁按 1）：結果頁以「能力 +」開頭、含「對齊 +」那一行', async () => {
    await threeRows(18, (debt) => firstSeed('瑞德加入', async () => {
      const state = await makeState({ cap: 30, openReports: 5, turn: 20, debt });
      assert.ok(reidReady(state), '瑞德的條件沒有成立，探針壞了');
      const was = { cap: state.cap, align: state.align };
      const lines = await pressThrough(() => checkLegend(state));
      if (!state.reid) return null;
      assert.ok(lines.some((line) => line.trim() === '你要怎麼做？'), '瑞德到來那一頁沒有停在抉擇頁');
      return { line: pageLine(lines, (line) => line.startsWith('能力 +') && line.includes('對齊 +')), after: state.debt,
               cap: round1(state.cap - was.cap), align: round1(state.align - was.align) };
    }), ({ cap, align }) => [
      '能力 +' + cap + '、對齊 +' + align + '、安全債 -18',
      '能力 +' + cap + '、對齊 +' + align + '、安全債 -3.7',
      '能力 +' + cap + '、對齊 +' + align,
    ]);
  });

  test('第一份文件（secret.mjs 的 first_document）：落差 12 以內那一支', async () => {
    const { fx } = byId(SECRETS, 'first_document');
    await threeRows(6, async (debt) => {
      const state = await makeState({ debt });
      assert.ok(state.cap - state.align <= 12, '落差超過 12，這一條測不到那一支');
      return runFx(fx, { debt, alignSeen: true }, whole);
    }, () => [
      '對齊 +5、公眾信任 +5、安全債 -6　七項裡，你還做到大部分',
      '對齊 +5、公眾信任 +5、安全債 -3.7　七項裡，你還做到大部分',
      '對齊 +5、公眾信任 +5　七項裡，你還做到大部分',
    ]);
  });

  test('effect() 的結算句照實際加減的量印安全債，減不到 1 就不印，原本就是 0 的印「已是 0」', async () => {
    for (const [decl, debt, want] of [
      [{ debt: -6 }, 30, '安全債 -6'], [{ debt: -6 }, 3.65, '安全債 -3.7'], [{ debt: -6 }, 1, '安全債 -1'],
      [{ debt: -6 }, 0.95, ''], [{ debt: -6 }, 0.4, ''], [{ debt: -6 }, 0, '安全債 ' + LEDGER_ZERO.floor],
      [{ money: -12, debt: -9, board: -3 }, 30, '資金 -$12M、安全債 -9、董事會信心 -3'],
      [{ money: -12, debt: -9, board: -3 }, 0.4, '資金 -$12M、董事會信心 -3'],
      [{ debt: -9, board: -3 }, 0.95, '董事會信心 -3'],
      [{ debt: 6 }, 0, '安全債 +6'],
    ]) {
      const at = JSON.stringify(decl) + '，安全債 ' + debt;
      const got = await runFx(effect(decl), { debt, board: 60 }, whole);
      assert.equal(got.line, want, at);
      assert.equal(got.after, Math.max(0, debt + decl.debt), at + '：跑完是 ' + got.after);
    }
  });

  /* 結算句由 accord.mjs 的 landedLine 組；拿 pactJointRun 的第一項量 */
  test('公約事件的結算句印實際減掉的安全債，減不到 1 就連同前面的「、」一起不印', async () => {
    const { fx } = byId(PACT_EVENTS, 'pactJointRun').opts[0];
    const tail = '、公眾信任 +10、董事會信心 -8　／　其他締約方的能力被拉近';
    for (const [debt, part] of [[30, '、安全債 -12'], [3.65, '、安全債 -3.7'], [1, '、安全債 -1'], [0.95, ''], [0.4, ''], [0, '']]) {
      const got = await runFx(fx, { debt, pact: 50, trust: 60, board: 60 }, whole);
      assert.equal(got.line, '公約履約 +20、對齊大幅提升' + part + tail, '安全債 ' + debt);
      assert.equal(got.after, Math.max(0, debt - 12), '安全債 ' + debt + '：跑完是 ' + got.after);
    }
  });

  /* 量的那幾個安全債含落在半格與門檻 1 邊上的。已經是 0 時只有 effect() 印到底的那一句，另外兩處不印 */
  test('扣之前的安全債相同、而且大於 0 時，effect()、公約事件的結算句與 debtDropText 印同一段', async () => {
    const debtOf = (line) => line.split('、').find((one) => one.startsWith('安全債')) || '';
    const { fx } = byId(PACT_EVENTS, 'pactJointRun').opts[0];
    for (const debt of [30, 12.95, 3.65, 1.05, 1, 0.96, 0.95, 0.5, 0.04, 0]) {
      const made = await runFx(effect({ debt: -12 }), { debt }, whole);
      const pact = await runFx(fx, { debt, pact: 50, trust: 60, board: 60 }, whole);
      const want = debtDropText(debt, Math.max(0, debt - 12));
      const floor = debt === 0 ? '安全債 ' + LEDGER_ZERO.floor : want;
      assert.deepEqual([debtOf(made.line), debtOf(pact.line)], [floor, want], '安全債 ' + debt);
    }
  });

  test('掃描：src/ 字串內容裡沒有寫死的「安全債 -數字」（每季的費率說明與 --audit 的時間線樣本除外）', () => {
    const HARD = /安全債\s*[-−－]\d/g;
    const SAMPLE = '資金 -$12M、安全債 -9、公眾信任 +3、董事會信心 -4';
    const OFF = String.fromCharCode(1);
    const hits = [];
    for (const f of srcFiles()) {
      const src = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
      const { kind } = classify(src);
      /* 只留字串內容，其餘換成一個不是空白的字元（\s* 跨不過字串的邊界）；換行留著，行號對得上 */
      const text = Array.from({ length: src.length }, (_, i) => (kind[i] === 's' || src[i] === LF ? src[i] : OFF)).join('');
      for (const m of text.matchAll(HARD)) {
        let from = m.index;
        while (from > 0 && kind[from - 1] === 's') from--;
        let to = m.index;
        while (to < src.length && kind[to] === 's') to++;
        const literal = src.slice(from, to);
        hits.push({
          at: f + ':' + src.slice(0, m.index).split(LF).length + ' ' + literal,
          every: text.slice(m.index - 2, m.index) === '每季',
          sample: f === 'audit.mjs' && literal === SAMPLE,
        });
      }
    }
    assert.ok(hits.length >= 9, `排除前只命中 ${hits.length} 處（每季 8 處＋樣本 1 處），探針壞了`);
    const bad = hits.filter((hit) => !hit.every && !hit.sample).map((hit) => hit.at);
    assert.deepEqual(bad, [], '這些字串把安全債的數字寫死了，要接 derive.mjs 的 debtDropText：\n  ' + bad.join('\n  '));
  });
});
