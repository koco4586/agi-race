import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm } from '../helpers.mjs';

/*
 * 灰項：游標停得上、選不到，停在上面照畫說明。
 *
 * 灰項底下的 tag 是「為什麼你現在不能按」的那一段話。游標到不了灰項的話，
 * 那段話永遠不會被畫出來 —— 所以 ↑/↓ 要一次走一格、不跳過灰項，
 * 而 Enter 與數字鍵照舊選不到它。
 *
 * 這一檔用按鍵驅動真的 select()，不能 enableAuto()：AUTO 下 select() 自己選、
 * out() 是空操作，兩件事都會讓這裡什麼都量不到。
 */

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, strip } = U;
const T = await import('../../src/core/term.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

const CR = String.fromCharCode(13);
const tick = () => new Promise((r) => setTimeout(r, 1));

const item = (label, value, extra) => ({ label, value, tag: label + '的說明', ...extra });
const GRAY = { disabled: true, reason: '灰掉的理由' };

/**
 * 開一個 select()，回傳驅動它的把手。frame 是最近一次畫出來的那一幀（帶色碼）；
 * 按鍵之後沒有重畫（Enter 或數字鍵按在灰項上）就留著上一幀。
 */
function drive(opts) {
  const run = { done: false, value: undefined, frame: [] };
  T.capBegin();
  run.settled = T.select({ title: '你要怎麼做？', allowQuit: false, ...opts })
    .then((v) => { run.done = true; run.value = v; });
  run.frame = T.capEnd(null);
  run.key = async (str, name) => {
    T.capBegin();
    process.stdin.emit('keypress', str, { name });
    await tick();
    const got = T.capEnd(null);
    if (got.length) run.frame = got;
  };
  return run;
}

/** 游標那一列在幀裡的位置、帶色碼的原文與去色的字。 */
function cursorRow(frame) {
  const at = frame.map(strip).findIndex((l) => l.includes('❯'));
  return { at, raw: frame[at] || '', text: at >= 0 ? strip(frame[at]) : '' };
}

afterEach(() => { process.stdin.removeAllListeners('keypress'); });

describe('灰項停得上、選不到', () => {
  test('S1 ↓ 停上中間的灰項：❯ 在那一列、整列仍是灰的、說明畫在底下；Enter 與數字鍵都選不到', async () => {
    const run = drive({ items: [item('第一項', 'a'), item('第二項', 'b', GRAY), item('第三項', 'c')] });
    assert.ok(cursorRow(run.frame).text.includes('第一項'), '起始游標應該在第一項');
    const grayOff = run.frame.map(strip).find((l) => l.includes('第二項'));

    await run.key(undefined, 'down');
    const row = cursorRow(run.frame);
    assert.ok(row.text.includes('第二項'), `↓ 應該停在灰項上，實際是 ${row.text}`);
    assert.ok(row.text.includes('✗ 灰掉的理由'), `灰項那一列要留著行內的理由：${row.text}`);
    assert.ok(row.raw.startsWith('  ' + C.gray + '❯ '), '游標在灰項上時整列要是灰的，而且帶 ❯');
    assert.ok(!row.raw.includes(C.Cyn), '灰項不該借用選中列的顏色 —— 那會讓它看起來按得下去');
    assert.equal(displayWidth(row.text), displayWidth(grayOff), '游標停上去之後那一列的寬度變了');
    assert.equal(strip(run.frame[row.at + 1]).trim(), '第二項的說明', '灰項的說明沒有畫在它底下');

    await run.key(CR, 'return');
    assert.equal(run.done, false, 'Enter 把灰項選下去了');
    await run.key('2', '2');
    assert.equal(run.done, false, '數字鍵把灰項選下去了');

    await run.key(undefined, 'down');
    await run.key(CR, 'return');
    await run.settled;
    assert.equal(run.value, 'c');
  });

  test('S2 confirm: number —— ↓ 停上灰項並畫出說明，灰項的數字不理，可選項的數字照選', async () => {
    const run = drive({ confirm: 'number',
      items: [item('第一項', 'a'), item('第二項', 'b', GRAY), item('第三項', 'c')] });
    await run.key(undefined, 'down');
    const row = cursorRow(run.frame);
    assert.ok(row.text.includes('第二項'), `↓ 應該停在灰項上，實際是 ${row.text}`);
    assert.equal(strip(run.frame[row.at + 1]).trim(), '第二項的說明', '灰項的說明沒有畫在它底下');

    await run.key('2', '2');
    assert.equal(run.done, false, '數字鍵把灰項選下去了');
    await run.key('3', '3');
    await run.settled;
    assert.equal(run.value, 'c', '數字鍵 3 應該選到第三項');
  });

  test('S3 ↑ 從第一項繞回最後一項，最後一項是灰的也停得上', async () => {
    const run = drive({ items: [item('第一項', 'a'), item('第二項', 'b'), item('第三項', 'c', GRAY)] });
    await run.key(undefined, 'up');
    const row = cursorRow(run.frame);
    assert.ok(row.text.includes('第三項') && row.text.includes('✗ 灰掉的理由'),
      `↑ 應該繞回最後一項（灰的），實際是 ${row.text}`);
    await run.key('1', '1');
    await run.settled;
    assert.equal(run.value, 'a');
  });
});

describe('改動之前就有的語意', () => {
  test('S4 起始游標：opts.start 指到灰項、或第一項就是灰的，都落在第一個可選項', async () => {
    const back = drive({ start: 'b', items: [item('第一項', 'a'), item('第二項', 'b', GRAY), item('第三項', 'c')] });
    assert.ok(cursorRow(back.frame).text.includes('第一項'),
      `start 指到灰項應該退回第一個可選項，實際是 ${cursorRow(back.frame).text}`);
    await back.key(CR, 'return');
    await back.settled;
    assert.equal(back.value, 'a');

    const first = drive({ items: [item('第一項', 'a', GRAY), item('第二項', 'b'), item('第三項', 'c')] });
    assert.ok(cursorRow(first.frame).text.includes('第二項'),
      `第一項是灰的，起始游標應該在第二項，實際是 ${cursorRow(first.frame).text}`);
    await first.key(CR, 'return');
    await first.settled;
    assert.equal(first.value, 'b');
  });

  test('S5 沒有灰項：↓ ↓ ↓ ↑ 依序停在第二、第三、第一、第三項，Enter 回傳游標那一項', async () => {
    const run = drive({ items: [item('第一項', 'a'), item('第二項', 'b'), item('第三項', 'c')] });
    const seen = [];
    for (const name of ['down', 'down', 'down', 'up']) {
      await run.key(undefined, name);
      seen.push(cursorRow(run.frame).text.includes('第一項') ? 1
        : cursorRow(run.frame).text.includes('第二項') ? 2 : 3);
    }
    assert.deepEqual(seen, [2, 3, 1, 3]);
    await run.key(CR, 'return');
    await run.settled;
    assert.equal(run.value, 'c');
  });
});

/*
 * 選項名後面那一段（灰項的「✗ 理由」、可選項的 hint）前面固定一個半形空格：選項名佔滿名字欄寬也不黏字，
 * 同一份選單每一列的那一段從同一欄起。沒有 hint、沒有理由的列不補這一格。
 */
describe('選項名後面那一格', () => {
  /** text 從第 col 欄（顯示寬度，0 起）起的那一個字；col 落在全形字中間回 null，超出行尾回空字串 */
  const charAt = (text, col) => {
    let width = 0;
    for (const ch of text) {
      if (width === col) return ch;
      if (width > col) return null;
      width += displayWidth(ch);
    }
    return '';
  };
  const FULL = '十二個全形字剛好佔滿名字';     // 24 欄，96 欄時的名字欄寬
  const ITEMS = [
    { label: FULL, value: 'a', hint: '$10M　對齊 +', tag: '說明' },
    { label: '短的', value: 'b', hint: '信任 −', tag: '說明' },
    { label: FULL, value: 'c', disabled: true, reason: '灰掉的理由', tag: '說明' },
    { label: '短的灰項', value: 'd', disabled: true, reason: '資金不足（需 $12M 以上的餘裕）', tag: '說明' },
    { label: '只有名字', value: 'e', tag: '說明' },
  ];

  test('S6 選項名與 ✗ 或 hint 之間恰好一個半形空格，每一列的 ✗ 與 hint 從同一欄起', () => {
    try {
      for (const cols of [100, 46]) {
        fixTerm(cols, 44);
        U.syncW();
        const at = 8 + U.labelWidth();                 // 前導四欄、編號兩欄、「. 」兩欄、名字欄
        assert.equal(U.labelWidth(), cols === 100 ? 24 : 12);
        for (let idx = 0; idx < 4; idx++) {
          const rows = T.menuLines({ title: '你要怎麼做？' }, ITEMS, idx).map(strip);
          ITEMS.forEach((it, k) => {
            const where = cols + ' 欄、游標在第 ' + (idx + 1) + ' 項、第 ' + (k + 1) + ' 列';
            const row = rows.find((line) => line.slice(4, 8) === ' ' + (k + 1) + '. ');
            assert.ok(row, where + '：找不到那一列');
            if (!it.hint && !it.reason) return;
            assert.equal(charAt(row, at), ' ', where + ' 選項名後面不是半形空格：' + row);
            assert.equal(charAt(row, at + 1), it.disabled ? '✗' : it.hint[0], where + ' 尾巴不是從同一欄起：' + row);
          });
        }
      }
    } finally {
      fixTerm(100, 44);
      U.syncW();
    }
  });

  test('S6 只有名字的列，名字欄後面不補空格', () => {
    try {
      for (const cols of [100, 46]) {
        fixTerm(cols, 44);
        U.syncW();
        const at = 8 + U.labelWidth();                 // 前導四欄、編號兩欄、「. 」兩欄、名字欄
        assert.equal(U.labelWidth(), cols === 100 ? 24 : 12);
        for (let idx = 0; idx < 4; idx++) {
          const rows = T.menuLines({ title: '你要怎麼做？' }, ITEMS, idx).map(strip);
          ITEMS.forEach((it, k) => {
            const where = cols + ' 欄、游標在第 ' + (idx + 1) + ' 項、第 ' + (k + 1) + ' 列';
            const row = rows.find((line) => line.slice(4, 8) === ' ' + (k + 1) + '. ');
            assert.ok(row, where + '：找不到那一列');
            if (it.hint || it.reason) return;
            assert.equal(displayWidth(row), at, where + ' 只有名字卻多了尾巴：「' + row + '」');
          });
        }
      }
    } finally {
      fixTerm(100, 44);
      U.syncW();
    }
  });

  test('S6 96 與 44 欄的選單，每一列都不超寬', () => {
    try {
      for (const cols of [100, 46]) {
        fixTerm(cols, 44);
        U.syncW();
        for (let idx = 0; idx < 4; idx++) {
          const rows = T.menuLines({ title: '你要怎麼做？' }, ITEMS, idx).map(strip);
          ITEMS.forEach((it, k) => {
            const where = cols + ' 欄、游標在第 ' + (idx + 1) + ' 項、第 ' + (k + 1) + ' 列';
            const row = rows.find((line) => line.slice(4, 8) === ' ' + (k + 1) + '. ');
            assert.ok(row, where + '：找不到那一列');
            assert.ok(displayWidth(row) <= U.screenW, where + ' 超寬：' + row);
          });
        }
      }
    } finally {
      fixTerm(100, 44);
      U.syncW();
    }
  });
});
