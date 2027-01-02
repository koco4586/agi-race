/*
 * 真實人物的頁：白字聲明是渲染層印的，五格都要標 real: true，同一件事寫在幾處就要寫得一樣。
 *
 * 五位真實研究者的事件走兩條演出路徑 —— 四位傳奇（legends/real-people.mjs 的
 * REAL_LEGENDS）走 grantLegend，Sanjay Ghemawat（DEAN_FOLLOWUPS.dean_sanjay）走
 * runPending 的後續事件。兩條路都只是把 real 旗標傳給 screens.mjs 的 eventLines，
 * 那一行「本遊戲中現實人物的對白與情節均屬虛構」在那裡印成白字、緊貼在灰色考據行上面。
 *
 * 檢查四件事：
 *   1. 五格都有 real: true —— 少一格，那個人的頁就沒有聲明
 *   2. real 的頁，ref 裡不再重述「虛構」—— 聲明只有一處，不會出現白字一句、灰字又一句
 *   3. 兩條路演出來的頁（到來是抉擇：抉擇頁與合作之後那一頁各一），每一頁白字那一行真的在（帶 C.Wht）、
 *      只有一次，而且它跟考據之間沒有別的內文；沒有 real 的頁一個字都不多
 *   4. Hassabis 的現職寫在五處（他那一格的 honor、內文、考據，人物頁那一條，Jeff Dean 的
 *      考據），五處都是 Alphabet 首席科學家 —— 只改一處的話，同一個人在同一局裡有兩個頭銜
 *
 * 畫出來的頁經過分頁器：白字可能落在一頁的最後一行、考據在下一頁的第一行，
 * 中間夾著狀態列（兩格縮排與 ── 開頭的行）。所以直接渲染的行驗「下一行就是考據」，
 * 畫出來的頁只驗「中間沒有三格縮排的內文行」。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

const { C, strip } = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { eventLines } = await import('../../src/screens.mjs');
await import('../../src/registry.mjs');
const { REAL_LEGENDS, REF_PEOPLE, DEAN_FOLLOWUPS } = await import('../../src/legends/real-people.mjs');
const { grantLegend } = await import('../../src/legends/legends.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');

T.setNoPause(true);

const NOTE = '本遊戲中現實人物的對白與情節均屬虛構';
const REAL_PAGES = [...REAL_LEGENDS, DEAN_FOLLOWUPS.dean_sanjay];

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;

/*
 * 跑 fn：停在抉擇頁就按 1。回傳抉擇頁（停下來那一刻之前畫的每一行）與合作之後那一頁（按下去之後畫的，
 * 數字鍵讓選單先重畫的那一幀丟掉）；沒有停在抉擇頁，ask 是空的。
 */
async function throughChoice(fn) {
  let done = false;
  let error;
  let ask = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  for (let i = 0; i < 400 && !done; i++) {
    await tick();
    if (done || !listening()) continue;
    ask = T.capEnd(null);
    T.capBegin();
    process.stdin.emit('keypress', '1', { name: '1' });
    T.capEnd(null);
    T.capBegin();
  }
  await run;
  const result = T.capEnd(null);
  process.stdin.removeAllListeners('keypress');
  assert.equal(error, undefined, String(error && error.stack));
  return { ask, result };
}

/** 白字那一行的索引；找不到回 -1。看的是原始行，顏色碼要對。 */
const noteAt = (lines) => lines.findIndex((l) => l.includes(C.Wht + NOTE + C.reset));

/** 白字在、只有一次、上面空一行；回傳它的索引。 */
function noteOnce(lines, who) {
  const i = noteAt(lines);
  assert.ok(i >= 0, `${who}：頁上沒有白字的「${NOTE}」`);
  assert.equal(lines.filter((l) => strip(l).includes(NOTE)).length, 1, `${who}：聲明印了不只一次`);
  assert.ok(strip(lines[i - 1] || '') === '', `${who}：白字上面要空一行`);
  return i;
}

/** 直接渲染的行：白字的下一行就是考據。 */
function checkLines(lines, who) {
  const i = noteOnce(lines, who);
  assert.ok(strip(lines[i + 1] || '').startsWith('   考據　'), `${who}：白字下一行要就是考據行`);
}

/** 畫出來的頁：白字之後第一個三格縮排的內文行就是考據（中間只准有空行與狀態列）。 */
function checkDrawn(lines, who) {
  const i = noteOnce(lines, who);
  const next = lines.slice(i + 1).map(strip).find((l) => /^ {3}\S/.test(l));
  assert.ok(next && next.startsWith('   考據　'), `${who}：白字之後的第一行內文要是考據，拿到：${next}`);
}

describe('五格都標 real: true', () => {
  test('REAL_LEGENDS 四格與 dean_sanjay', () => {
    const bad = REAL_PAGES.filter((e) => e.real !== true).map((e) => e.id || e.t);
    assert.deepEqual(bad, [], '沒標 real: true 的：' + bad.join('、'));
    assert.equal(REAL_PAGES.length, 5);
  });

  test('real 的頁，ref 只列出處與事實，不再重述「虛構」', () => {
    const bad = REAL_PAGES.filter((e) => !e.ref || /虛構/.test(e.ref)).map((e) => e.id || e.t);
    assert.deepEqual(bad, [], 'ref 缺了或還有「虛構」：' + bad.join('、'));
  });
});

describe('同一件事寫在幾處，每一處寫得一樣', () => {
  test('Hassabis 的現職：五處都寫 Alphabet 首席科學家，沒有一處寫 Google 首席科學家', () => {
    const legend = (id) => REAL_LEGENDS.find((entry) => entry.id === id);
    const hassabis = legend('hassabis');
    const places = {
      'honor': hassabis.m.honor,
      '內文': hassabis.body.join(''),
      '考據': hassabis.ref,
      '人物頁': REF_PEOPLE.items.find((person) => person.t === 'Demis Hassabis').d,
      'Jeff Dean 的考據': legend('jdean').ref,
    };
    const off = Object.entries(places)
      .filter(([, text]) => !text.includes('Alphabet 首席科學家') || text.includes('Google 首席科學家'))
      .map(([where]) => where);
    assert.deepEqual(off, [], '這幾處寫的跟別處不一樣：' + off.join('、'));
  });
});

describe('渲染層：白字一行，緊貼考據', () => {
  test('eventLines：real 的頁有那一行、下一行是考據；沒有 real 的頁沒有', () => {
    const base = { kicker: 'k', title: 't', color: C.Grn, body: ['內文'], fx: ['效果'], ref: '出處' };
    checkLines(eventLines({ ...base, real: true }, {}), 'eventLines real');
    const plain = eventLines(base, {});
    assert.equal(noteAt(plain), -1, '沒有 real 的頁不該印聲明');
    assert.equal(plain.filter((l) => strip(l).includes(NOTE)).length, 0);
    /* 頁高只多一行：白字接手了考據行前面那個空行 */
    assert.equal(eventLines({ ...base, real: true }, {}).length, plain.length + 1);
  });

  for (const L of REAL_LEGENDS) {
    test(`grantLegend：${L.m.name} 的抉擇頁與合作之後那一頁，各一行白字緊貼考據`, async () => {
      const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
      const { ask, result } = await throughChoice(() => grantLegend(state, L));
      checkDrawn(ask, L.m.name + ' 抉擇頁');
      checkDrawn(result, L.m.name + ' 合作之後那一頁');
    });
  }

  test('runPending：Sanjay Ghemawat 的抉擇頁與合作之後那一頁，各一行白字緊貼考據', async () => {
    const state = await makeState({ cap: 60, money: 1e6 });
    state.pending = [{ at: state.turn, id: 'dean_sanjay', data: {} }];
    const { ask, result } = await throughChoice(() => runPending(state));
    checkDrawn(ask, 'dean_sanjay 抉擇頁');
    checkDrawn(result, 'dean_sanjay 合作之後那一頁');
  });
});
