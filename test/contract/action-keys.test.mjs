import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import readline from 'node:readline';
import { PassThrough } from 'node:stream';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 行動選單一項一鍵：每一項一個鍵，按了就送出，Enter 不送出；1～9、0、-、=、Backspace 剛好是鍵盤最上面那一排，上下鍵留給讀游標那一項的說明。
 * 鍵綁行動：每一個行動拿 ACTION_KEYS 裡跟它在 ACTIONS 同一個位置的鍵，還沒解鎖的行動那一個號碼空著；鍵不會動，才能靠肌肉記憶。
 *
 * 檢查的是：
 *   A1  14 項的行動選單（13 個行動＋查看資訊，L3 起那一種）：1～9、0、-、=、Backspace 各送出第 1～13 項，
 *       h 送出查看資訊，編號欄印的就是那一個鍵；Backspace 兩種序列（BS、DEL）都是第 13 項；ACTIONS 不超過 13 項
 *   A4  Backspace 的鍵標：Windows 上沒有 WT_SESSION 的舊主控台印兩個以內的 ASCII 字，其餘印 KEY_BS（bsShown）；
 *       ASCII 相容模式（setSafe(true)）畫出來的第 13 項也是那一個 ASCII 字
 *   A5  不該送出的鍵不送出：灰項的鍵不送出、游標不動；L0 那一張（看得到 1、2、6、7、- 與 h）按沒解鎖的那幾個號碼
 *       （3、4、5、8、9、0、=、Backspace）都不送出，h 送出查看資訊。灰項與沒解鎖是兩處程式、同一句規矩，
 *       紅的時候印出是灰項還是 L0
 *   A2  Enter（CR、LF）不送出、游標也不動；↑/↓ 只換游標與底下的說明、不送出；提示行是 KEY_HINT、不提 Enter，
 *       46 與 98 欄都在版面寬度以內（一行不折）
 *   A3  五種局（L0、L2 遊說沒解鎖、L2 遊說解鎖、L4 共管在選單上、L4 共管不在）：同一個行動每一種局拿到同一個鍵；
 *       十三個行動的鍵兩兩不同、照 ACTIONS 的順序恰好是 1～9、0、-、=、backspace（actionItems 直接讀鍵，不畫畫面）
 *
 * 按鍵從真的 readline 解出來：位元組寫進一條 PassThrough，emitKeypressEvents 解成 (str, key) 再轉給 process.stdin，
 * 跟遊戲 initInput() 同一個解法 —— '-'、'=' 沒有 key.name、BS 與 DEL 都叫 backspace，是 readline 給的、不是測試捏的。
 * 提示行與 Backspace 的鍵標讀 core/term.mjs 的 KEY_HINT、KEY_BS：這兩個常數的字逐字等於快照，
 * 由 picked-words.test.mjs 的 PW1 檢查。
 * 鍵標看終端（bsShown 讀 process.platform 與 WT_SESSION），這一檔先把 WT_SESSION 定住：畫出來的一律是 KEY_BS，不看跑的機器。
 *
 * 這一檔不能 enableAuto()：AUTO 下 select() 自己選、out() 是空操作，畫面一行都收不到。
 */

process.env.WT_SESSION = 'action-keys';
const U = await import('../../src/core/util.mjs');
const { displayWidth, fit, padL, strip } = U;
const T = await import('../../src/core/term.mjs');
const { KEY_BS, KEY_HINT, bsShown } = T;
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { actionItems, actionMenu } = await import('../../src/loop.mjs');

const ESC = String.fromCharCode(27);
const BS = String.fromCharCode(8);
const DEL = String.fromCharCode(127);
const CR = String.fromCharCode(13);
const LF = String.fromCharCode(10);
const UP = ESC + '[A';
const DOWN = ESC + '[B';
/* 第 1～13 項按的字（第 13 項另按 DEL 一次），第 14 項查看資訊是 h */
const TYPED = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', BS];

const wire = new PassThrough();
readline.emitKeypressEvents(wire);
wire.on('keypress', (str, key) => process.stdin.emit('keypress', str, key));

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const size = (cols, rows) => { fixTerm(cols, rows); U.syncW(); };

/** 編號欄上印的字：第 13 項是 KEY_BS，第 14 項是 h */
const shownKey = (i) => (i === 12 ? KEY_BS : i === 13 ? 'h' : TYPED[i]);
/** 一項在選單上的那一段：「鍵（兩欄靠右）. 選項名」 */
const rowText = (items, i) => padL(shownKey(i), 2) + '. ' + items[i].label;
/** 游標那一列（去色碼），沒有就是空字串 */
const cursorOf = (frame) => frame.filter((line) => line.includes('❯')).pop() || '';

/** 等到入口掛上監聽（或跑完），收下這段期間畫的那一幀（去色碼） */
async function frameAfter(run) {
  await tick();
  for (let i = 0; i < 200 && !listening() && !run.done; i++) await tick();
  await tick();
  return T.capEnd(null).map(strip);
}

/** 開始跑行動選單，收第一幀 */
async function start(state) {
  const run = { done: false, value: undefined };
  T.capBegin();
  run.p = Promise.resolve().then(() => actionMenu(state)).then((value) => { run.done = true; run.value = value; });
  run.first = await frameAfter(run);
  return run;
}

/** 位元組寫進終端那一條線（readline 解成按鍵），收下一幀 */
async function type(run, bytes) {
  T.capBegin();
  wire.write(bytes);
  return frameAfter(run);
}

/** 收掉這一場：還在等鍵就按 h，拔掉殘留的監聽 */
async function close(run) {
  if (!run.done && listening()) await type(run, 'h');
  process.stdin.removeAllListeners('keypress');
  if (!run.done) throw new Error('按 h 沒有收掉行動選單');
  await run.p;
}

/** 14 項全部可選的行動選單（L4、錢夠、公開呼籲不在冷卻、曙光揭露了） */
async function fullState() {
  const state = await makeState({ cap: 40, money: 5e9, worldLevel: 4, reg: 60, board: 80, appealCooldown: 0, accord: 50 });
  state.dawn.revealed = true;
  return state;
}

describe('行動選單一項一鍵', () => {
  test('A1 14 項的行動選單：1～9、0、-、=、Backspace 與 h 各送出那一項，編號欄印的就是那個鍵', async () => {
    size(100, 60);
    assert.ok(ACTIONS.length <= TYPED.length, `ACTIONS 有 ${ACTIONS.length} 項，行動的鍵只有 ${TYPED.length} 個`);
    const state = await fullState();
    const items = actionItems(state);
    assert.equal(items.length, 14, '探針不是 14 項的行動選單');
    const greys = items.filter((it) => it.disabled).map((it) => it.value);
    assert.equal(greys.length, 0, '探針有灰項：' + greys.join('、'));
    const bad = [];

    const shown = await start(state);
    try {
      items.forEach((_, i) => {
        if (!shown.first.some((line) => line.includes(rowText(items, i)))) bad.push(`第 ${i + 1} 項：畫面上沒有「${rowText(items, i)}」`);
      });
    } finally {
      await close(shown);
    }

    const presses = TYPED.map((bytes, i) => [bytes, i]).concat([[DEL, 12], ['h', 13]]);
    for (const [bytes, at] of presses) {
      const name = bytes === BS ? 'BS' : bytes === DEL ? 'DEL' : bytes;
      const run = await start(state);
      try {
        await type(run, bytes);
        if (!run.done) bad.push(`${name}：沒有送出`);
        else if (run.value !== items[at].value) bad.push(`${name}：送出 ${run.value}，應該是第 ${at + 1} 項 ${items[at].value}`);
      } finally {
        await close(run);
      }
    }
    assert.equal(bad.length, 0, report('一項一鍵不對（哪一項或哪一鍵：哪裡不對）', bad));
  });

  test('A4 Backspace 的鍵標照終端：舊主控台與 ASCII 相容模式印 ASCII 字，其餘印 KEY_BS', async () => {
    size(100, 60);
    const state = await fullState();
    const items = actionItems(state);
    const bad = [];

    const old = bsShown('win32', {});
    if (old === KEY_BS || !/^[!-~]{1,2}$/.test(old)) bad.push(`Windows 舊主控台：Backspace 鍵標是「${old}」，要兩個以內的 ASCII 字`);
    if (bsShown('win32', { WT_SESSION: '1' }) !== KEY_BS) bad.push('Windows Terminal（有 WT_SESSION）：Backspace 鍵標不是 KEY_BS');
    if (bsShown('linux', {}) !== KEY_BS || bsShown('darwin', {}) !== KEY_BS) bad.push('Windows 以外：Backspace 鍵標不是 KEY_BS');
    if (displayWidth(KEY_BS) > 2) bad.push(`KEY_BS：${displayWidth(KEY_BS)} 欄，編號欄只有兩欄`);

    /* ASCII 相容模式：SAFE_PAIRS 沒有 KEY_BS 那個字，第 13 項印舊主控台那一個 ASCII 字 */
    T.setSafe(true);
    try {
      const safe = await start(state);
      try {
        const want = padL(old, 2) + '. ' + items[12].label;
        if (!safe.first.some((line) => line.includes(want))) bad.push(`ASCII 相容模式：畫面上沒有「${want}」`);
      } finally {
        await close(safe);
      }
    } finally {
      T.setSafe(false);
    }
    assert.equal(bad.length, 0, report('Backspace 的鍵標不對（哪一種終端：哪裡不對）', bad));
  });

  test('A5 不該送出的鍵不送出：灰項的鍵不送出、游標不動，L0 按沒解鎖的號碼不送出', async () => {
    size(100, 60);
    const bad = [];
    const grey = await fullState();
    grey.appealCooldown = 3;
    const greyItems = actionItems(grey);
    const at = greyItems.findIndex((it) => it.value === 'appeal');
    assert.ok(at > 0 && greyItems[at].disabled, '公開呼籲在冷卻時應該是灰項');
    const greyRun = await start(grey);
    try {
      const drawn = await type(greyRun, TYPED[at]);
      if (greyRun.done) bad.push(`灰項（第 ${at + 1} 項）：按它的鍵送出了`);
      if (drawn.length) bad.push(`灰項（第 ${at + 1} 項）：按它的鍵重畫了 ${drawn.length} 行`);
      if (!cursorOf(await type(greyRun, DOWN)).includes(rowText(greyItems, 1))) bad.push(`灰項（第 ${at + 1} 項）：按過它的鍵，↓ 之後游標不在第 2 項`);
    } finally {
      await close(greyRun);
    }

    /* L0、監管還在開局那一格（遊說沒解鎖）：選單上是 1、2、6、7、- 與 h，其餘號碼空著 */
    const early = await makeState({ cap: 0, money: 5e9, reg: 8 });
    const earlyItems = actionItems(early);
    assert.deepEqual(earlyItems.map((it) => it.hotkey), ['1', '2', '6', '7', '-', 'h'], 'L0 探針的選單不是 1、2、6、7、- 與 h');
    const gaps = [...TYPED.filter((bytes, i) => !earlyItems.some((it) => it.value === ACTIONS[i].id)), DEL];
    assert.deepEqual(gaps.map((bytes) => (bytes === BS ? 'BS' : bytes === DEL ? 'DEL' : bytes)),
      ['3', '4', '5', '8', '9', '0', '=', 'BS', 'DEL'], 'L0 探針沒解鎖的號碼不對');
    for (const bytes of gaps) {
      const name = bytes === BS ? 'BS' : bytes === DEL ? 'DEL' : bytes;
      const earlyRun = await start(early);
      try {
        await type(earlyRun, bytes);
        if (earlyRun.done) bad.push(`L0：按沒解鎖的 ${name} 送出了 ${earlyRun.value}`);
      } finally {
        await close(earlyRun);
      }
      if (earlyRun.value !== 'info') bad.push(`L0：按過 ${name} 之後，h 送出的是 ${earlyRun.value}`);
    }
    assert.equal(bad.length, 0, report('不該送出的鍵送出了（灰項或 L0：哪裡不對）', bad));
  });

  test('A3 解鎖了哪些行動都不影響鍵：同一個行動拿同一個鍵，查看資訊一律是 h', async () => {
    const accordOff = await fullState();
    accordOff.dawn.revealed = false;
    const PROBES = [
      ['L0', await makeState({ cap: 0, money: 5e9, reg: 8 })],
      ['L2 遊說沒解鎖', await makeState({ cap: 25, money: 5e9, reg: 8 })],
      ['L2 遊說解鎖', await makeState({ cap: 25, money: 5e9, reg: 30 })],
      ['L4 共管在選單上', await fullState()],
      ['L4 共管不在選單上', accordOff],
    ];
    const on = (state, id) => actionItems(state).some((it) => it.value === id);
    /* 前提：五種局真的是那五種（遊說、共管兩邊各一份；L2 那兩份對齊、紅隊、產品都在） */
    assert.ok(!on(PROBES[1][1], 'lobby') && on(PROBES[2][1], 'lobby'), '前提：L2 兩份的遊說一份沒解鎖、一份解鎖');
    assert.ok(on(PROBES[3][1], 'accord') && !on(PROBES[4][1], 'accord'), '前提：L4 兩份的共管一份在選單上、一份不在');
    assert.ok(['align', 'redteam', 'deploy'].every((id) => on(PROBES[1][1], id)), '前提：L2 的對齊、紅隊、產品在選單上');
    const keyOf = Object.create(null);
    const bad = [];
    for (const [name, state] of PROBES) {
      const items = actionItems(state);
      if (items[items.length - 1].hotkey !== 'h') bad.push(name + '：查看資訊不是 h');
      const acts = items.filter((it) => it.value !== 'info');
      for (const it of acts) {
        if (keyOf[it.value] === undefined) keyOf[it.value] = it.hotkey;
        else if (keyOf[it.value] !== it.hotkey) bad.push(name + '：' + it.value + ' 拿到 ' + it.hotkey + '，別的局是 ' + keyOf[it.value]);
      }
    }
    assert.equal(bad.length, 0, report('同一個行動在不同的局拿到不同的鍵（哪一種局：哪裡不對）', bad));
  });

  test('A3 同一張行動選單上，沒有兩個行動共用一個鍵', async () => {
    const accordOff = await fullState();
    accordOff.dawn.revealed = false;
    const PROBES = [
      ['L0', await makeState({ cap: 0, money: 5e9, reg: 8 })],
      ['L2 遊說沒解鎖', await makeState({ cap: 25, money: 5e9, reg: 8 })],
      ['L2 遊說解鎖', await makeState({ cap: 25, money: 5e9, reg: 30 })],
      ['L4 共管在選單上', await fullState()],
      ['L4 共管不在選單上', accordOff],
    ];
    const bad = [];
    for (const [name, state] of PROBES) {
      const items = actionItems(state);
      const acts = items.filter((it) => it.value !== 'info');
      const keys = acts.map((it) => it.hotkey);
      if (new Set(keys).size !== keys.length) bad.push(name + '：同一個鍵給了兩項：' + keys.join(' '));
    }
    assert.equal(bad.length, 0, report('同一個行動在不同的局拿到不同的鍵（哪一種局：哪裡不對）', bad));
  });

  test('A3 十三個行動的鍵照 ACTIONS 的順序，恰好是 1～9、0、-、=、Backspace', async () => {
    const WANT = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'backspace'];
    assert.equal(ACTIONS.length, WANT.length, `ACTIONS 有 ${ACTIONS.length} 項`);
    const accordOff = await fullState();
    accordOff.dawn.revealed = false;
    const PROBES = [
      ['L0', await makeState({ cap: 0, money: 5e9, reg: 8 })],
      ['L2 遊說沒解鎖', await makeState({ cap: 25, money: 5e9, reg: 8 })],
      ['L2 遊說解鎖', await makeState({ cap: 25, money: 5e9, reg: 30 })],
      ['L4 共管在選單上', await fullState()],
      ['L4 共管不在選單上', accordOff],
    ];
    const keyOf = Object.create(null);
    for (const [, state] of PROBES) {
      const items = actionItems(state);
      const acts = items.filter((it) => it.value !== 'info');
      for (const it of acts) {
        if (keyOf[it.value] === undefined) keyOf[it.value] = it.hotkey;
      }
    }
    assert.deepEqual(ACTIONS.map((a) => keyOf[a.id]), WANT, '十三個行動的鍵不是照 ACTIONS 的順序');
  });

  test('A2 行動選單上按 Enter（CR、LF）不送出，游標也不動', async () => {
    size(100, 60);
    const state = await fullState();
    const items = actionItems(state);
    /** 游標停在第幾項（從 1 起）；沒有停在任何一項是 0 */
    const rowOf = (frame) => items.findIndex((_, i) => cursorOf(frame).includes(rowText(items, i))) + 1;
    const bad = [];
    const run = await start(state);
    try {
      let at = rowOf(run.first);
      for (const [bytes, name] of [[CR, 'CR'], [LF, 'LF']]) {
        const frame = await type(run, bytes);
        if (run.done) bad.push(`Enter（${name}）送出了 ${run.value}`);
        if (run.done) continue;
        /* 畫面沒有重畫，frame 就是空的：畫面上的游標還在原來那一項 */
        const shown = frame.length ? rowOf(frame) : at;
        if (shown !== at) bad.push(`Enter（${name}）：游標從第 ${at} 項動到第 ${shown} 項`);
        /* 程式記的游標動了、畫面沒有重畫，按 ↓ 才看得出來：↓ 要停在畫面上那一項的下一項 */
        const below = rowOf(await type(run, DOWN));
        if (below !== shown + 1) bad.push(`Enter（${name}）之後按 ↓：游標在第 ${below} 項，應該在第 ${shown + 1} 項`);
        at = below;
      }
    } finally {
      await close(run);
    }
    assert.equal(bad.length, 0, report('Enter、↑/↓ 或提示行不對（哪一個鍵或哪一個寬度：哪裡不對）', bad));
  });

  test('A2 行動選單上按 ↑／↓ 只換游標與底下的說明，不送出', async () => {
    size(100, 60);
    const state = await fullState();
    const items = actionItems(state);
    const tagOf = (i) => strip(fit([].concat(items[i].tag)[0] || '', U.screenW - 8)).trim();
    /** 游標停在第 i 項、底下那一行是第 i 項的說明 */
    const onItem = (frame, i) => {
      const at = frame.findIndex((line) => line.includes('❯'));
      return at >= 0 && frame[at].includes(rowText(items, i)) && (frame[at + 1] || '').trim() === tagOf(i);
    };
    const bad = [];
    const run = await start(state);
    try {
      if (!onItem(run.first, 0)) bad.push('第一幀游標不在第 1 項、或底下不是它的說明');
      if (!onItem(await type(run, DOWN), 1)) bad.push('↓ 之後游標不在第 2 項、或底下不是它的說明');
      if (!onItem(await type(run, UP), 0)) bad.push('↑ 之後游標不在第 1 項、或底下不是它的說明');
      if (run.done) bad.push(`↑/↓ 送出了 ${run.value}`);
    } finally {
      await close(run);
    }
    assert.equal(bad.length, 0, report('Enter、↑/↓ 或提示行不對（哪一個鍵或哪一個寬度：哪裡不對）', bad));
  });

  test('A2 行動選單的提示行是 KEY_HINT，不提 Enter', async () => {
    size(100, 60);
    const state = await fullState();
    const bad = [];
    const run = await start(state);
    try {
      const hint = run.first[run.first.length - 1].trim();
      if (hint !== KEY_HINT) bad.push(`提示行是「${hint}」，不是 KEY_HINT`);
      if (/enter/i.test(KEY_HINT)) bad.push('KEY_HINT 提了 Enter');
    } finally {
      await close(run);
    }
    assert.equal(bad.length, 0, report('Enter、↑/↓ 或提示行不對（哪一個鍵或哪一個寬度：哪裡不對）', bad));
  });

  test('A2 行動選單的提示行在 46 與 98 欄都是一行，不超寬', async () => {
    const state = await fullState();
    const bad = [];
    for (const cols of [46, 98]) {
      size(cols, 60);
      const drawn = await start(state);
      try {
        const last = drawn.first[drawn.first.length - 1];
        if (last.trim() !== KEY_HINT) bad.push(`${cols} 欄：最後一行不是 KEY_HINT：${last}`);
        if (displayWidth(last) > U.screenW) bad.push(`${cols} 欄：提示行 ${displayWidth(last)} 欄，版面 ${U.screenW} 欄`);
      } finally {
        await close(drawn);
      }
    }
    size(100, 44);
    assert.equal(bad.length, 0, report('Enter、↑/↓ 或提示行不對（哪一個鍵或哪一個寬度：哪裡不對）', bad));
  });
});
