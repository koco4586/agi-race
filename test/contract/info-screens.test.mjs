import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 「查看資訊」底下那幾頁的互動外殼：畫得出來、翻得動頁、回得去。
 *
 *   時間線        24 與 44 列：翻到最後一頁再翻回第一頁，每一幀是 tlPageLines 那一頁加上選單（不是的話，紅的那一行
 *                 印第幾行開始不一樣、畫的是什麼、那一頁該是什麼），高度不超過列數 − 1（paint() 從上面砍）；
 *                 結局回顧那一份的最後一項叫「結束回顧」
 *   這一局結束了  回顧時間線、研究考據、回到主選單，三條都回得來
 *   查看資訊      從行動選單進去，六頁各開一次再返回，最後在離開確認先按「繼續玩」再按「離開遊戲」：
 *                 gameLoop 回傳 __QUIT__，季數、錢與各項數值不動，時間線與帳本不長，一顆亂數都不抽
 *   你做過的事    帳本是空的時候兩句「還沒有」、一頁、返回；翻頁那兩項照樣佔第 1、2 項，兩項都灰
 *
 * 這些頁在 --sim 裡一次都不跑（autoChoice 從不回傳 info，無人值守的 select() 從不回傳 __QUIT__），
 * 十個平衡數字量不到它們，只有這裡檢查得到。
 *
 * 這一檔不能 enableAuto()：無人值守下 out() 是空操作、select() 自己選，畫面一行都收不到。
 * 鍵盤從外面補：select() 掛 keypress 監聽的那一刻就是它畫完一幀、在等鍵的時候。
 * 按哪一個數字從畫出來的選單上照標籤找，不寫死位置。
 */

const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { memoryScreen } = await import('../../src/memory.mjs');
const { postEnding, timelineScreen, tlBudget, tlPageLines, tlPaginate } = await import('../../src/timeline.mjs');
const { gameLoop } = await import('../../src/loop.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
/* 按一個字鍵（數字、q、行動選單上查看資訊的 h）：str 與 key.name 都是那個字 */
function press(key) {
  process.stdin.emit('keypress', key, { name: key });
}

/*
 * 九項以內的選單上，標籤含 label 的那一項的數字鍵；沒有就是 null。
 * 從一幀的最後面找：前一頁不停下來的畫面（對手頁、名冊）也畫在同一幀裡，正在等鍵的選單一定在最後。
 */
function numberOf(frame, label) {
  const row = frame.map(strip).reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
  return row ? row.match(/(\d+)\.\s/)[1] : null;
}

/*
 * 跑 fn；每一次它停在 select() 上，就把畫出來的那一幀交給 next(frame) 決定按什麼鍵，回傳 null 就停。
 * 回傳每一幀、fn 有沒有返回、返回值與丟出的例外。
 */
async function drive(fn, next, limit = 60) {
  const frames = [];
  let done = false;
  let value;
  let error;
  T.capBegin();
  const run = Promise.resolve().then(fn).then((got) => { value = got; }, (err) => { error = err; })
    .finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 600 && !done && frames.length < limit; turn++) {
      await tick();
      if (done || !listening()) continue;
      const frame = T.capEnd(null);
      T.capBegin();
      frames.push(frame);
      const key = next(frame);
      if (key === null) break;
      press(key);
      /* 這一鍵把選單按掉了：select() 按掉之前會再畫一次自己，那一次不是下一幀 */
      if (!listening()) {
        T.capEnd(null);
        T.capBegin();
      }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  return { frames, done, value, error };
}

/* 在指定的終端尺寸下跑 fn，跑完還原成 100 × 44 */
async function atTerm(cols, rows, fn) {
  fixTerm(cols, rows);
  U.syncW();
  try {
    return await fn();
  } finally {
    fixTerm(100, 44);
    U.syncW();
  }
}

describe('時間線', () => {
  const KINDS = ['minor', 'legend', 'policy', 'crimson', 'milestone', 'rainbow', 'leave', 'historic', 'accord', 'dawn'];

  async function timelineState() {
    const state = await makeState({ cap: 60 });
    state.timeline = [...Array(40).keys()].map((at) => ({
      y: 2026 + Math.floor(at / 4), q: (at % 4) + 1, kind: KINDS[at % KINDS.length],
      text: '第 ' + (at + 1) + ' 項紀錄，寫得長一點好撐滿那一欄', note: at % 3 ? '附註 ' + (at + 1) : '',
    }));
    return state;
  }

  /* 翻到最後一頁，再翻回第一頁，然後按最後一項。翻頁的兩項一直在（用不到的是灰項，按了不動），翻到哪照頁碼判 */
  function walker(last) {
    let back = false;
    return (frame) => {
      const row = frame.map(strip).find((line) => /第 \d+ \/ \d+ 頁/.test(line));
      const [page, total] = row ? row.match(/第 (\d+) \/ (\d+) 頁/).slice(1).map(Number) : [1, 1];
      if (!back && page < total) return numberOf(frame, '下一頁');
      back = true;
      return page > 1 ? numberOf(frame, '上一頁') : numberOf(frame, last);
    };
  }

  for (const rows of [24, 44]) {
    test(`${rows} 列：每一幀是 tlPageLines 那一頁加上選單，高度不超過終端；翻到底再翻回第一頁`, async () => {
      const state = await timelineState();
      await atTerm(98, rows, async () => {
        const pages = tlPaginate(state.timeline, tlBudget());
        assert.ok(pages.length >= 3, '探針不到三頁');
        const got = await drive(() => timelineScreen(state), walker('返回'));
        assert.ok(got.done, '按了返回還沒有回來');
        const order = [...pages.keys(), ...[...pages.keys()].reverse().slice(1)];
        assert.equal(got.frames.length, order.length,
          `翻到底再翻回第一頁該是 ${order.length} 幀（${pages.length} 頁），實際 ${got.frames.length} 幀`);
        got.frames.forEach((frame, at) => {
          const page = order[at];
          const head = tlPageLines(state, pages[page], page, pages.length, state.timeline.length);
          /* 不是那一頁的話，印第幾行開始不一樣、畫的是什麼、那一頁那一行該是什麼 */
          const row = head.findIndex((line, i) => frame[i] !== line);
          const show = (line) => (line === undefined ? '（沒有這一行）'
            : strip(line).trim() ? strip(line) : '（空行）');
          const where = row < 0 ? ''
            : `：第 ${row + 1} 行畫的是「${show(frame[row])}」，那一頁該是「${show(head[row])}」`;
          assert.deepEqual(frame.slice(0, head.length), head, `第 ${at + 1} 幀不是第 ${page + 1} 頁` + where);
          assert.ok(frame.length <= rows - 1, `第 ${at + 1} 幀 ${frame.length} 行，終端只留 ${rows - 1} 行`);
        });
      });
    });
  }

  test('結局回顧那一份：最後一項叫「結束回顧」，按了就回來', async () => {
    const state = await timelineState();
    const got = await drive(() => timelineScreen(state, true), (frame) => numberOf(frame, '結束回顧'));
    assert.ok(got.done, '按了「結束回顧」還沒有回來');
    assert.equal(numberOf(got.frames[0], '返回'), null, '結局回顧那一份不該有「返回」那一項（最後一項叫「結束回顧」）');
  });

  test('這一局結束了：回顧時間線、研究考據、回到主選單，三條都回得來', async () => {
    const state = await timelineState();
    const script = [['回顧發展時間線', '接下來？'], ['結束回顧', '發展時間線'], ['研究考據', '接下來？'],
      ['q', '選擇主題'], ['回到主選單', '接下來？']];
    let step = 0;
    const got = await drive(() => postEnding(state), (frame) => {
      const [label, where] = script[step++] || [];
      if (!label) return null;
      assert.ok(frame.map(strip).some((line) => line.includes(where)), `第 ${step} 步不在「${where}」`);
      return label === 'q' ? 'q' : numberOf(frame, label);
    });
    assert.ok(got.done, `第 ${step} 步之後沒有回到主選單`);
    assert.equal(step, script.length, `這一局結束了那幾頁該走完 ${script.length} 步，只走了 ${step} 步`);
  });
});

describe('查看資訊與離開確認', () => {
  test('六頁各開一次再返回，繼續玩、離開遊戲：回傳 __QUIT__，不消耗時間、不抽亂數', async () => {
    const state = await makeState({ cap: 40, money: 1e6 });
    const KEEP = ['turn', 'year', 'q', 'money', 'cap', 'align', 'trust', 'reg', 'debt', 'board', 'mood'];
    const before = Object.fromEntries(KEEP.map((key) => [key, state[key]]));
    const counts = [state.timeline.length, state.ledger.length];
    /* [要在畫面上看到的字, 要按的標籤]；標籤是 info 的時候按 h（行動選單上查看資訊的鍵），q 直接按 */
    const INFO = '規則與能力等級表';
    const script = [
      ['這一季，你要做什麼？', 'info'],
      [INFO, '對手'], [INFO, '團隊名冊'], [INFO, '發展時間線'], ['發展時間線', '返回'],
      [INFO, '你做過的事'], ['具體是哪幾次', '返回'], [INFO, '規則與能力等級表'],
      [INFO, '研究考據'], ['選擇主題', 'q'], [INFO, '返回'],
      ['這一季，你要做什麼？', 'q'], ['確定要離開嗎？', '繼續玩'],
      ['這一季，你要做什麼？', 'q'], ['確定要離開嗎？', '離開遊戲'],
    ];
    let step = 0;
    const stuck = [];
    seedRng(7);
    const expected = rand();
    seedRng(7);
    let got;
    let next;
    try {
      got = await drive(() => gameLoop(state), (frame) => {
        const [where, label] = script[step] || [];
        if (!where) return null;
        if (!frame.map(strip).some((line) => line.includes(where))) stuck.push(`第 ${step + 1} 步不在「${where}」`);
        step++;
        if (label === 'info') return 'h';
        return label === 'q' ? 'q' : numberOf(frame, label);
      }, 80);
    } finally {
      next = rand();
      unseedRng();
    }
    assert.deepEqual(stuck, [], report('查看資訊與離開確認有幾步停的不是該停的那一頁（第幾步、該在哪一頁）', stuck));
    assert.equal(next, expected, '查看資訊或離開確認抽了亂數');
    assert.equal(got.error, undefined, 'gameLoop 跑到一半丟錯：' + String(got.error && got.error.stack));
    assert.ok(got.done, `第 ${step} 步之後 gameLoop 沒有返回`);
    assert.deepEqual(got.value, ['__QUIT__'],
      'gameLoop 該回傳只有 __QUIT__ 一項的陣列，實際回傳 ' + JSON.stringify(got.value));
    assert.equal(step, script.length, `查看資訊與離開確認該走完 ${script.length} 步，只走了 ${step} 步`);
    const after = Object.fromEntries(KEEP.map((key) => [key, state[key]]));
    const moved = KEEP.filter((key) => after[key] !== before[key])
      .map((key) => key + ' ' + before[key] + ' → ' + after[key]);
    assert.deepEqual(after, before, '查看資訊或離開確認改了 state：' + moved.join('、'));
    assert.deepEqual([state.timeline.length, state.ledger.length], counts,
      `查看資訊或離開確認讓時間線或帳本變長了：時間線 ${counts[0]} → ${state.timeline.length} 筆、` +
      `帳本 ${counts[1]} → ${state.ledger.length} 筆`);
  });
});

describe('你做過的事', () => {
  test('帳本是空的：兩句「還沒有」，一頁，返回', async () => {
    const state = await makeState();
    state.ledger = [];
    state.marks = {};
    const got = await drive(() => memoryScreen(state), (frame) => numberOf(frame, '返回'));
    assert.ok(got.done, '按了返回還沒有回來');
    assert.equal(got.frames.length, 1, '空帳本該只畫一幀（一頁）就返回，實際 ' + got.frames.length + ' 幀');
    const text = got.frames[0].map(strip);
    assert.ok(text.some((line) => line.includes('還沒有任何選擇被記下來。')),
      '空帳本那一頁少了「還沒有任何選擇被記下來。」那一句');
    assert.ok(text.some((line) => line.includes('（還沒有）')), '空帳本那一頁少了「（還沒有）」那一句');
    assert.ok(text.some((line) => line.includes('第 1 / 1 頁')), '空帳本的頁碼不是第 1 / 1 頁');
    /* 翻頁的兩項固定佔第 1、2 項；只有一頁，兩項都是灰的（灰項整列在灰字裡，標籤前面沒有 reset） */
    const greyRow = (label) => {
      const line = got.frames[0].filter((row) => strip(row).includes(label)).pop() || '';
      return Boolean(line) && !line.includes(U.C.reset + label) && !line.includes(U.C.bold + label);
    };
    assert.deepEqual([numberOf(got.frames[0], '前面一點'), numberOf(got.frames[0], '更早以前')], ['1', '2'],
      '空帳本的翻頁項不在第 1、2 項');
    assert.ok(greyRow('前面一點') && greyRow('更早以前'), '空帳本的翻頁項不是灰的');
  });
});
