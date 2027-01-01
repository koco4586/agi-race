/*
 * 事件頁的三行狀態列：溢位時要犧牲誰。
 *
 * 這一行一定會溢位，而且是設計上就知道會溢位的 —— 幣值隨紀元長大，
 * 同一個 L9 局面，舊幣值是「$75B · 估值 $60T」，新幣值是
 * 「$3.25T · 估值 $132T」，多出來的位數把整行推過 screenW-2。
 * statusStrip 的處理是整欄拿掉，不截斷數字（截斷會變成「估值 $32…」，
 * 玩家看到的是錯的量級）。那個處理是對的，這裡檢查的是**拿掉的順序**。
 *
 * COLS=80 不是隨便挑的：util.mjs 的 termCols() 沒有 TTY 時就回 80，
 * 所以那是這個遊戲實際上最常見的寬度，也是最會擠的那一檔。
 */
process.env.COLS = '80';          // 必須早於任何會呼叫 syncW() 的東西

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/* screenW 是 export let，syncW() 會重新指派它 —— 留著整個 namespace，不要解構。 */
const U = await import('../../src/core/util.mjs');
const { displayWidth, strip, syncW } = U;
const { statusStrip, header } = await import('../../src/dashboard.mjs');
const { readinessShown } = await import('../../src/derive.mjs');

/* 從開局到滿能力，每一檔都配一組「那個時候真的會有」的錢與營收。 */
const RUNGS = [
  [5, 360, 16], [20, 4e3, 120], [40, 4e4, 3e3], [55, 2e5, 2e4],
  [62, 6e5, 8e4], [70, 1.2e6, 2e5], [80, 6e5, 6e5], [88, 2e6, 1.2e6],
  [96, 3.3e6, 3e6], [100, 8e6, 6e6],
];
/* alignSeen：對齊那一格的閘門（align-reveal）。這一節量的是溢位，要最寬的那一版：估值讀的授權收入平均（licQ）也給滿 */
const at = (cap, money, rev) =>
  makeState({ cap, money, lastRevenue: rev, revQ: rev, licQ: rev, alignSeen: true });
/* statusStrip 回傳 ['', 標題列, 內容列, 分隔線] */
const bar = (state) => strip(statusStrip(state)[2]);

describe('狀態列：就緒度一出現就不會再被犧牲', () => {
  /*
   * 就緒度是結局判定的一半（endings.mjs 的 rd >= 0.82 / 0.68 / 0.52）；
   * 估值在狀態條上只是顯示，少這一欄不影響任何判定。
   * 所以溢位時該先丟的是估值，不是就緒。
   *
   * 它在「對齊研究」解鎖之前本來就不畫（derive.mjs 的 readinessShown，
   * 門檻對跑在 align-reveal）。那幾層跳過 —— 這一節檢查的是犧牲順序，
   * 不是閘門本身，而最窄的那一層也正好是最不會溢位的那一層。
   */
  test('COLS=80：每一個畫得出就緒的能力層，都沒有被犧牲掉', async () => {
    const missing = [];
    for (const [cap, money, rev] of RUNGS) {
      const state = await at(cap, money, rev);
      if (!readinessShown(state)) continue;
      const t = bar(state);
      if (t.indexOf('就緒') < 0) missing.push(`cap ${cap}：${t.trim()}`);
    }
    assert.deepEqual(missing, [], missing.join('\n  '));
  });

  test('連終端縮到最窄，就緒都還在', async () => {
    const missing = [];
    for (const cols of [60, 70, 80, 90, 110]) {
      process.env.COLS = String(cols);
      syncW();
      for (const [cap, money, rev] of RUNGS) {
        const state = await at(cap, money, rev);
        if (!readinessShown(state)) continue;
        const t = bar(state);
        if (t.indexOf('就緒') < 0) missing.push(`${cols} 欄 cap ${cap}`);
      }
    }
    process.env.COLS = '80';
    syncW();
    assert.deepEqual(missing, [], missing.join('、'));
  });
});

describe('狀態列不會超寬，也不會把數字切一半', () => {
  test('每一行都在 screenW 以內', async () => {
    const over = [];
    for (const cols of [60, 70, 80, 90, 110]) {
      process.env.COLS = String(cols);
      syncW();
      for (const [cap, money, rev] of RUNGS) {
        const state = await at(cap, money, rev);
        for (const l of statusStrip(state)) {
          if (displayWidth(strip(l)) > U.screenW) over.push(`${cols} 欄 cap ${cap}：${displayWidth(strip(l))} > ${U.screenW}`);
        }
      }
    }
    process.env.COLS = '80';
    syncW();
    assert.deepEqual(over, [], over.slice(0, 6).join('\n  '));
  });

  test('沒有任何一欄被 fit() 切成「估值 $32…」', async () => {
    const cut = [];
    for (const [cap, money, rev] of RUNGS) {
      const t = bar(await at(cap, money, rev));
      if (t.indexOf('…') >= 0) cut.push(`cap ${cap}：${t.trim()}`);
    }
    assert.deepEqual(cut, [], cut.join('\n  '));
  });
});

describe('被犧牲掉的那兩欄，在完整儀表板上另有一行', () => {
  /*
   * 這是「先丟估值、再丟民意」站得住腳的前提：兩個都不是真的消失。
   * 估值在完整儀表板是 p=2 的那一行，民意跟風險併在同一行（p=0，裁不掉）。
   * 前提垮了的話，犧牲順序就要重新想一次。
   */
  test('估值與民意都出現在 header() 裡', async () => {
    for (const [cap, money, rev] of RUNGS) {
      const text = header(await at(cap, money, rev)).map((l) => strip(l)).join('\n');
      assert.ok(text.indexOf('估值') >= 0, `cap ${cap} 的完整儀表板沒有估值`);
      assert.ok(text.indexOf('民意') >= 0, `cap ${cap} 的完整儀表板沒有民意`);
    }
  });

  test('寬終端放得下的時候，七欄一個都不少', async () => {
    process.env.COLS = '120';
    syncW();
    const t = bar(await at(96, 3.3e6, 3e6));
    for (const k of ['能力', '對齊', '就緒', '風險', '民意', '估值']) {
      assert.ok(t.indexOf(k) >= 0, `寬終端上也少了「${k}」：${t.trim()}`);
    }
    process.env.COLS = '80';
    syncW();
  });
});
