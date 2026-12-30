import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 翻頁選單的游標。
 *
 *   G1  時間線（局中與結局之後的回顧）、你做過的事：第二頁起按一次 Enter 就到下一頁；最後一頁按 Enter 就離開
 *       —— 游標停在「下一頁」「更早以前」，最後一頁停在「返回」「結束回顧」
 *   G2  對手頁：非最後一頁游標在「下一頁」，最後一頁在「返回」；--audit／--preview 畫的那一份（rivalPages）游標同一項
 *
 * 這一檔不能 enableAuto()：AUTO 下 select() 自己選、out() 是空操作。
 */

const U = await import('../../src/core/util.mjs');
const { strip } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { memoryScreen } = await import('../../src/memory.mjs');
const { timelineScreen } = await import('../../src/timeline.mjs');
const { rivalPages } = await import('../../src/rivals.mjs');

T.setNoPause(true);
fixTerm(100, 30);
U.syncW();

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const ENTER = String.fromCharCode(13);
const cursorOf = (frame) => strip(frame.filter((line) => strip(line).includes('❯')).pop() || '');
const pageOf = (frame) => {
  const row = frame.map(strip).find((line) => /第 \d+ \/ \d+ 頁/.test(line));
  return row ? row.match(/第 (\d+) \/ (\d+) 頁/).slice(1).map(Number) : null;
};

/* 只按 Enter：每一幀記下來，直到選單離開；回傳那幾幀與按了幾次 */
async function enterOnly(fn, limit = 40) {
  const frames = [];
  let done = false;
  T.capBegin();
  const run = Promise.resolve().then(fn).finally(() => { done = true; });
  let presses = 0;
  try {
    for (let turn = 0; turn < 400 && !done && presses < limit; turn++) {
      await tick();
      if (done || !listening()) continue;
      frames.push(T.capEnd(null));
      T.capBegin();
      process.stdin.emit('keypress', ENTER, { name: 'return' });
      presses++;
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  return { frames, presses, done };
}

async function longTimeline() {
  const state = await makeState({ cap: 60 });
  state.timeline = [...Array(40).keys()].map((at) => ({
    y: 2026 + Math.floor(at / 4), q: (at % 4) + 1, kind: 'policy', text: '第 ' + (at + 1) + ' 項紀錄', note: '附註 ' + (at + 1),
  }));
  return state;
}

async function longLedger() {
  const state = await makeState({ cap: 60 });
  state.chose = {}; state.marks = {};
  state.ledger = [...Array(60).keys()].map((at) => ({ y: 2026 + Math.floor(at / 4), q: (at % 4) + 1, kind: 'minor', id: 'e' + at, t: '第 ' + (at + 1) + ' 個選擇', l: '選了第一項', m: [] }));
  return state;
}

describe('翻頁選單只按 Enter', () => {
  test('G1 時間線（局中、結局之後）與你做過的事：一頁一次 Enter 往下翻，最後一頁一次 Enter 離開', async () => {
    const bad = [];
    for (const [name, open, next, leave] of [
      ['時間線', async () => { const s = await longTimeline(); return () => timelineScreen(s); }, '下一頁', '返回'],
      ['結局之後的時間線', async () => { const s = await longTimeline(); return () => timelineScreen(s, true); }, '下一頁', '結束回顧'],
      ['你做過的事', async () => { const s = await longLedger(); return () => memoryScreen(s); }, '更早以前', '返回'],
    ]) {
      const run = await enterOnly(await open());
      const pages = run.frames.map(pageOf);
      const total = pages[0] ? pages[0][1] : 0;
      if (total < 3) bad.push(name + '：探針只有 ' + total + ' 頁，這一條要三頁以上');
      if (!run.done) bad.push(name + '：按了 ' + run.presses + ' 次 Enter 還沒離開');
      if (run.presses !== total) bad.push(name + '：' + total + ' 頁按了 ' + run.presses + ' 次 Enter（每一頁要恰好一次）');
      pages.forEach((page, i) => { if (!page || page[0] !== i + 1) bad.push(name + '：第 ' + (i + 1) + ' 次 Enter 之前停在 ' + JSON.stringify(page)); });
      run.frames.forEach((frame, i) => {
        const want = i < run.frames.length - 1 ? next : leave;
        if (!cursorOf(frame).includes(want)) bad.push(name + '：第 ' + (i + 1) + ' 頁游標在「' + cursorOf(frame).trim() + '」，應該在「' + want + '」');
      });
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('G2 對手頁：非最後一頁游標在「下一頁」、最後一頁在「返回」，--audit／--preview 畫的那一份同一項', async () => {
    fixTerm(100, 24);
    U.syncW();
    try {
      const state = await makeState({ cap: 60 });
      state.dawn.revealed = true;
      const pages = rivalPages(state);
      assert.ok(pages.length >= 2, '對手頁只有 ' + pages.length + ' 頁，這一條要兩頁以上');
      pages.forEach((frame, i) => {
        const want = i < pages.length - 1 ? '下一頁' : '返回';
        assert.ok(cursorOf(frame).includes(want), '第 ' + (i + 1) + ' 頁游標在「' + cursorOf(frame).trim() + '」，應該在「' + want + '」');
      });
    } finally {
      fixTerm(100, 30);
      U.syncW();
    }
  });
});
