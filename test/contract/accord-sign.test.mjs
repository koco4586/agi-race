import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, fixTerm, makeState, srcFiles } from '../helpers.mjs';

/*
 * 共管到 100 的兩頁：決定頁（storylines/accord.mjs 的 accordAskPage）與不簽頁（accordRefusePage）。
 *
 * 檢查的是：
 *   同一份      非無人值守下驅動保險絲 accordSign、按 2：選單開著的時候還沒簽、問的那一季已經記下；
 *              畫出來的決定頁（游標在第 1、第 2 項）、狀態條與不簽頁，去色碼逐行等於兩支組頁函式那一份
 *   只有一份    兩頁的字在 src/ 只出現一次 —— accordAsk、--audit、--preview 都走那兩支，沒有人自己再組一份
 *   結案的字    兩頁的字是審過結案的：改任何一個字，雜湊就變
 *
 * 這一檔不能 enableAuto()：AUTO 下 out() 是空操作、select() 自己選，畫面一行都收不到。
 */

const U = await import('../../src/core/util.mjs');
const { strip } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { accordAskPage, accordRefusePage, accordSign } = await import('../../src/storylines/accord.mjs');
const { statusStrip } = await import('../../src/dashboard.mjs');
const { eventLines } = await import('../../src/screens.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
const press = (str, name) => process.stdin.emit('keypress', str, { name });

/* 推到 100、還沒問過的一局 */
async function fullState() {
  const state = await makeState({ accord: 100, turn: 38 });
  state.dawn.revealed = true;
  return state;
}

describe('畫出來的就是組頁函式那一份', () => {
  test('按 2：選單開著的時候還沒簽；決定頁兩個游標位置、狀態條與不簽頁逐行相同', async () => {
    const state = await fullState();
    const ask = accordAskPage(state);
    const menu = { ...ask, header: ask.head };
    const decision = [...T.menuLines(menu, ask.items, 0), ...T.menuLines(menu, ask.items, 1)];
    T.capBegin();
    let done = false;
    const run = accordSign(state).then(() => { done = true; });
    await tick();
    const open = { done, united: state.united, asked: state.accordAsked };
    press('2', '2');
    for (let i = 0; i < 40 && !done; i++) await tick();
    const drawn = T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
    await run;
    assert.deepEqual(open, { done: false, united: false, asked: state.turn }, '選單開著的那一刻');
    const refused = [...statusStrip(state), ...eventLines(accordRefusePage(), state, {}, true)];
    assert.deepEqual(drawn.map(strip), [...decision, ...refused].map(strip));
  });
});

describe('兩頁的字', () => {
  test('在 src/ 只有一份', () => {
    const MARKS = ['全球共管協議：你要怎麼做？', '這張紙，只會攤開這一次。', '「穿梭外交」一詞出自隨行的記者',
      '歷史級抉擇 · 你沒有簽', '十三站，沒有一站收回。'];
    for (const mark of MARKS) {
      const hits = srcFiles().flatMap((f) => {
        const n = fs.readFileSync(path.join(SRC_DIR, f), 'utf8').split(mark).length - 1;
        return n ? [f + ' ' + n + ' 次'] : [];
      });
      assert.deepEqual(hits, ['storylines/accord.mjs 1 次'], mark);
    }
  });

  /*
   * 雜湊的是：決定頁的內文那一段（accordAskPage 的 story，96 欄，去色碼）、選單標題、兩項的 label / hint / tag、不簽頁整個物件。
   * 字是審過結案的 —— 改字要先重審，審過再把印出來的新雜湊抄過來。
   */
  const TEXT_SHA256 = '0a35f4434b80bea9eaced827c68478e7a38f50a57b60d47551bab837d3bb17b7';
  test('是審過結案的那一份', async () => {
    const state = await fullState();
    const ask = accordAskPage(state);
    const text = JSON.stringify({
      head: ask.story().map(strip),
      title: ask.title,
      items: ask.items.map((it) => [it.label, it.hint, it.tag]),
      refuse: accordRefusePage(),
    });
    const sha = createHash('sha256').update(text).digest('hex');
    assert.equal(sha, TEXT_SHA256, '兩頁的字變了（雜湊 ' + sha + '）：' + text);
  });
});
