import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 開源提案那一頁：遊戲裡畫出來的，就是 openSourcePage 組的那一份。
 *
 * openSourceEvent、--preview、--audit 三處都拿 openSourcePage 的回傳值；這一檔檢查的是第一處沒有自己再組一份：
 *   第 1、2、3 次真的跑一次 openSourceEvent，選單上方那一段 story（去色碼）逐行等於 openSourcePage(state, n) 的；
 *   三次的標題三個不同，各自是第 n 格的標題；
 *   太高先翻頁時，留在選單上方的是那一頁的標題與「上一代能力 …　〈名次標籤〉：…」那一行；名次照現在排，標籤帶「現在」。
 *
 * 驅動法照 event-confirm.test.mjs 的 probe：capBegin / capEnd 收畫面，停在選單上就按數字鍵收尾。
 * 注意：這一檔不能 enableAuto()。AUTO 下 select() 自己選、out() 是空操作，畫面收不到。
 */

const U = await import('../../src/core/util.mjs');
const { round1, seedRng, strip, syncW, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
const { openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');

T.setNoPause(true);

const MENU_TITLE = '你要怎麼回應？';
const tick = () => new Promise((done) => setTimeout(done, 1));
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/*
 * 在 state 上真的跑一次 openSourceEvent，當它是這一場的第 n 次：回傳選單第一次出現之前畫過的每一行（去色碼），
 * 與它開演那一刻 openSourcePage(state, n) 組的那一頁。沒過出場機率就重來；停在選單上就按 3 收尾。
 */
async function playPage(state, n) {
  for (let i = 0; i < 300; i++) {
    state.osCd = 0;
    state.osCount = n - 1;
    const want = openSourcePage(state, n);
    T.capBegin();
    let done = false;
    const run = Promise.resolve().then(() => openSourceEvent(state)).then(() => { done = true; });
    for (let k = 0; k < 40 && !done; k++) await tick();
    const frame = T.capEnd(null).map(strip);
    if (done) { await run; continue; }
    T.capBegin();
    for (let k = 0; k < 40 && !done; k++) { press('3'); await tick(); }
    T.capEnd(null);
    await run;
    return { frame, want };
  }
  throw new Error('開源提案三百次都沒有停在選單上，探針壞了');
}

/* 選單標題那一行上面、選單自己補的那一行空白之上的 len 行 */
function aboveMenu(frame, len) {
  const at = frame.findIndex((line) => line.trim() === MENU_TITLE);
  assert.ok(at > len, '畫面上找不到選單，或選單上方不夠 ' + len + ' 行');
  assert.equal(frame[at - 1], '', '選單標題上面那一行該是 menuLines 自己補的空白');
  return frame.slice(at - 1 - len, at - 1);
}

/* 在 cols × rows 的終端上，同一個 state 依序演第 1、2、3 次 */
async function playAll(cols, rows) {
  fixTerm(cols, rows);
  syncW();
  seedRng(3);
  const state = await makeState({ cap: 50, money: 5e9, turn: 20 });
  const runs = [];
  try {
    for (const n of [1, 2, 3]) runs.push(await playPage(state, n));
  } finally {
    unseedRng();
  }
  return runs;
}

describe('openSourceEvent 畫的就是 openSourcePage 那一頁', () => {
  test('第 1、2、3 次：選單上方的 story 逐行等於 openSourcePage 回傳的那一份（46 與 100 欄）', async () => {
    for (const cols of [46, 100]) {
      const runs = await playAll(cols, 60);
      runs.forEach(({ frame, want }, i) => {
        const story = want.story.map(strip);
        assert.deepEqual(aboveMenu(frame, story.length), story, cols + ' 欄第 ' + (i + 1) + ' 次');
      });
    }
  });

  test('三次的標題三個不同，各自是第 n 格的標題；先翻頁的時候留在選單上方的也是它', async () => {
    const titles = [];
    for (const { frame, want } of await playAll(100, 60)) {
      const shown = aboveMenu(frame, want.story.length)[3].trim();
      assert.equal(shown, want.title);
      titles.push(shown);
    }
    assert.equal(new Set(titles).size, 3, '三次的標題：' + titles.join(' / '));
    /* 24 列放不下整頁：story 先翻頁印完，選單上方只留標題與上一代能力那一行 */
    for (const { frame, want } of await playAll(100, 24)) {
      const kept = aboveMenu(frame, 4);
      assert.deepEqual(kept.slice(0, 3), ['', '  ' + want.title, '']);
      const head = '   上一代能力 ' + round1(want.gen.lastGen) + '　';
      const tail = '：' + want.ordinal;
      assert.ok(kept[3].startsWith(head) && kept[3].endsWith(tail), '上一代能力那一行：' + kept[3]);
      assert.ok(kept[3].slice(head.length, -tail.length).includes('現在'), '名次標籤沒有帶「現在」：' + kept[3]);
    }
  });
});

describe('世界排名照實際名次', () => {
  test('上一代排第 2、第 6、第 7：ordinal 是「第二強」「第六強」「第 7 強」，事實那一行帶著它', async () => {
    fixTerm(100, 60);
    syncW();
    /* [名次, 比上一代強的對手有幾家, 曙光揭露了沒有, 那一個名次的字]；比上一代強的另外還有自己現在這一代 */
    const CASES = [[2, 0, false, '第二強'], [6, 4, false, '第六強'], [7, 4, true, '第 7 強']];
    for (const [rank, above, dawn, want] of CASES) {
      const state = await makeState({ cap: 50, money: 5e9, turn: 20 });
      const lastGen = state.cap - 11;
      state.rivals.forEach((rival, i) => Object.assign(rival, { alive: true, cap: lastGen + (i < above ? 5 : -5) }));
      Object.assign(state.dawn, { revealed: dawn, cap: lastGen + 5 });
      const page = openSourcePage(state, 1);
      assert.equal(page.gen.rank, rank, '名次造錯了');
      assert.equal(page.ordinal, want, '第 ' + rank + ' 名');
      const fact = page.story.map(strip).filter((line) => line.includes(want));
      assert.equal(fact.length, 1, '第 ' + rank + ' 名：事實那一行不是一行');
      assert.ok(fact[0].includes(String(round1(lastGen))), '第 ' + rank + ' 名：事實那一行沒有上一代能力：' + fact[0]);
    }
  });
});
