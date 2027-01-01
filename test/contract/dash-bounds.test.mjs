import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, fixTerm } from '../helpers.mjs';

/*
 * 儀表板上的數字、協議那一行、揭露之後的安全債那三個字，與欄位的上下界。
 *
 *   B1  印在畫面上的落差夾在 0 以上、對齊夾在 100 以下：儀表板、狀態條、結局頁、風險揭露頁四處；
 *       狀態本身照舊（gapOf 還是負的、對齊還是 118.6），只改印出來的字
 *   B2  協議那一行：曙光揭露之前不畫；揭露之後照畫；推過的進度回到 0 照畫一行、不整行消失；拒簽與沒推過不畫
 *   B3  協議那一行是核心狀態：header 的預算再小也在；22 列、全開 14 項的行動選單整幀放得下，而且畫得到它
 *   B4  上下界只有一份（derive.mjs 的 BOUNDS）：BOUNDS 每一欄都在 FIELDS 裡、界相同（沒有上界的 FIELDS 不寫 max）；
 *       clampAll 收的九欄逐欄造界外的值，收完等於 FIELDS 的 min／max；沒有上界的不往下夾、界內的不動。
 *       公約履約在 BOUNDS 裡、不在 clampAll 裡（accord.mjs 動它的時候當場夾）
 * 揭露頁演過之後，風險那一行多了「安全債」三個字（演過之前不印，是 debt-before-reveal.test.mjs 的 DR29 檢查的）：
 *   B5  只印三個字、後面不接數
 *   B6  顏色照 30／50／70 分四段：綠、黃、橙、紅（門檻是結局判定的那三道）
 *   B7  46 欄：多了那三個字也不超寬、同一行民意的字不被截
 *   B8  22～60 列：多了那三個字，儀表板不多一行（一個元素裡夾著換行的也算一行）、核心狀態都在
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, strip, syncW } = U;
syncW();
await import('../../src/registry.mjs');
const D = await import('../../src/derive.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { capBegin, capEnd, menuBudget, menuLines, setNoPause } = await import('../../src/core/term.mjs');
const { showEnding } = await import('../../src/endings.mjs');
const { riskRevealPage } = await import('../../src/safety.mjs');
const { ACT_TAG_ROWS, visibleActions } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const ESC = String.fromCharCode(27);
const NL = String.fromCharCode(10);

setNoPause(true);
const plain = (lines) => lines.map((line) => strip(line));
const rowOf = (lines, key) => plain(lines).find((line) => line.includes(key)) || '';

async function endingLines(state) {
  const prev = capBegin();
  await showEnding(state, 'ALIGNED', { rival: 'Heliacal Dynamics' });
  return plain(capEnd(prev));
}

describe('印在畫面上的落差與對齊不出界', () => {
  test('B1 落差印 0 以上、對齊印 100 以下；狀態本身照舊', async () => {
    const ahead = await makeState({ cap: 27.2, align: 33.4, alignSeen: true, riskSeen: true, year: 2029, q: 4 });
    const over = await makeState({ cap: 99, align: 118.6, alignSeen: true, riskSeen: true, year: 2039, q: 2 });
    assert.ok(D.gapOf(ahead) < 0, 'gapOf 被改了：狀態裡的落差本來就可以是負的');
    assert.equal(over.align, 118.6, '對齊本身被夾了');

    const gapRow = rowOf(header(ahead), '落差');
    assert.match(gapRow, /落差 0(\s|$)/, '儀表板的落差不是 0：' + gapRow);
    assert.ok(!/落差 -/.test(gapRow), '儀表板印了負的落差：' + gapRow);

    const alignRow = rowOf(header(over), '對齊');
    assert.match(alignRow, / 100(\s|$)/, '儀表板的對齊不是 100：' + alignRow);
    assert.ok(!alignRow.includes('118.6'), '儀表板印了 118.6：' + alignRow);

    const strip1 = plain(statusStrip(over)).join(' ');
    assert.ok(strip1.includes('對齊 100') && !strip1.includes('118.6'), '狀態條的對齊不是 100：' + strip1);

    const fx = plain(riskRevealPage(ahead).fx).join(' ');
    assert.ok(fx.includes('落差 0') && !fx.includes('落差 -'), '風險揭露頁的落差不是 0：' + fx);

    const stat = (lines) => lines.find((line) => line.includes('能力') && line.includes('落差')) || '';
    const end1 = stat(await endingLines(ahead));
    assert.match(end1, /落差\s+0(\s|$)/, '結局頁的落差不是 0：' + end1);
    const end2 = stat(await endingLines(over));
    assert.match(end2, /對齊\s+100(\s|$)/, '結局頁的對齊不是 100：' + end2);
    assert.ok(!end2.includes('118.6'), '結局頁印了 118.6：' + end2);
  });
});

describe('協議那一行', () => {
  test('B2 協議那一行只在曙光揭露之後、推過共管又沒有拒簽時才畫，進度掉回 0 也照畫', async () => {
    const state = await makeState({ accord: 10 });
    state.dawn.revealed = false;
    assert.equal(rowOf(header(state), '協議'), '', '曙光揭露之前就畫了協議那一行');

    state.dawn.revealed = true;
    const shown = rowOf(header(state), '協議');
    assert.match(shown, /協議 .* 10(\s|$)/, '揭露之後協議那一行不在，或數字不是 10：' + shown);

    D.clampAll(state);
    assert.equal(state.accordPeak, 10, 'clampAll 沒有記下推到過的最高值');
    state.accord = 0;
    D.clampAll(state);
    const zero = rowOf(header(state), '協議');
    assert.match(zero, /協議 .* 0(\s|$)/, '推過的進度回到 0，協議那一行整行不見了：' + JSON.stringify(zero));

    state.accordRefused = true;
    assert.equal(rowOf(header(state), '協議'), '', '拒簽之後還畫協議那一行');

    const fresh = await makeState({ accord: 0 });
    fresh.dawn.revealed = true;
    assert.equal(rowOf(header(fresh), '協議'), '', '一次都沒推過也畫了協議那一行');
  });

  test('B3 預算再小也在；22 列全開 14 項的行動選單整幀放得下、畫得到它', async () => {
    const state = await makeState({ accord: 40, alignSeen: true });
    state.dawn.revealed = true;
    for (const budget of [5, 8, 12]) {
      assert.ok(rowOf(header(state, budget), '協議'), 'budget=' + budget + ' 時協議那一行被丟了');
    }
    const items = actionItems(state);
    for (let k = items.length; k < 14; k++) items.splice(items.length - 1, 0, { label: '佔一格 ' + k, value: 'pad' + k });
    process.env.ROWS = '22';
    syncW();
    try {
      const lines = menuLines({ compact: true, titleOptional: true,
        header: () => header(state, menuBudget(items.length, true, ACT_TAG_ROWS)), title: 'x', desc: ['y'] }, items, 0);
      assert.ok(lines.length <= 21, '22 列的終端畫出了 ' + lines.length + ' 行，paint() 只留 21 行（' + items.length + ' 項）');
      const frame = plain(lines);
      for (const key of ['資金', '能力', '對齊', '協議']) {
        assert.ok(frame.some((line) => line.startsWith('  ' + key + ' ')), '22 列的那一幀裡沒有「' + key + '」那一行');
      }
      /* 選項列是「鍵. 選項名」，行動選單的鍵不全是數字（0、-、=、Backspace、h），照選項名一項一項找 */
      const shown = items.filter((it) => frame.some((line) => line.includes('. ' + it.label)));
      assert.equal(shown.length, items.length, '有選項被擠出那一幀');
    } finally {
      process.env.ROWS = '44';
      syncW();
    }
  });
});

describe('欄位的上下界只有一份', () => {
  test('B4 derive.mjs 匯出 BOUNDS，這張表沒有原型', () => {
    const { BOUNDS } = D;
    assert.ok(BOUNDS && typeof BOUNDS === 'object', 'derive.mjs 沒有匯出 BOUNDS');
    assert.equal(Object.getPrototypeOf(BOUNDS), null, 'BOUNDS 要是 Object.create(null)：拿欄名查表，不能查到 toString');
  });

  test('B4 BOUNDS 的每一欄都在 FIELDS 裡，上下界相同', async () => {
    const { FIELDS } = await import('../../src/events.mjs');
    const { BOUNDS } = D;
    for (const [key, [lo, hi]] of Object.entries(BOUNDS)) {
      const field = FIELDS[key];
      assert.ok(field, 'BOUNDS 有 ' + key + '，FIELDS 沒有');
      assert.equal(field.min, lo, key + ' 的下界：FIELDS ' + field.min + '，BOUNDS ' + lo);
      assert.equal(field.max, hi === Infinity ? undefined : hi,
        key + ' 的上界：FIELDS ' + field.max + '，BOUNDS ' + hi + '（沒有上界的 FIELDS 不寫 max）');
    }
  });

  test('B4 BOUNDS 的欄恰好是 clampAll 收的九欄加公約履約', () => {
    const { BOUNDS } = D;
    /* clampAll 收的九欄；公約履約不在裡面 */
    const CLAMPED = ['trust', 'reg', 'mood', 'board', 'talent', 'align', 'cap', 'debt', 'compute'];
    assert.deepEqual(Object.keys(BOUNDS).sort(), [...CLAMPED, 'pact'].sort(), 'BOUNDS 的欄不是 clampAll 那九欄加公約履約');
  });

  test('B4 clampAll 把九欄收回 FIELDS 的上下界，界內的與沒有上界的不動', async () => {
    const { FIELDS } = await import('../../src/events.mjs');
    const { clampAll } = D;
    const CLAMPED = ['trust', 'reg', 'mood', 'board', 'talent', 'align', 'cap', 'debt', 'compute'];
    for (const key of CLAMPED) {
      const { min, max } = FIELDS[key];
      const below = await makeState({ [key]: min - 7.5 });
      clampAll(below);
      assert.equal(below[key], min, key + ' 造到下界以下 7.5，clampAll 之後不是 FIELDS 的 min（' + min + '）');
      const high = max === undefined ? 1e7 : max + 7.5;
      const above = await makeState({ [key]: high });
      clampAll(above);
      assert.equal(above[key], max === undefined ? high : max,
        key + (max === undefined ? ' 沒有上界，clampAll 卻把 1e7 夾了' : ' 造到上界以上 7.5，clampAll 之後不是 FIELDS 的 max（' + max + '）'));
      const inside = await makeState({ [key]: min + 0.25 });
      clampAll(inside);
      assert.equal(inside[key], min + 0.25, key + ' 在界內，clampAll 動了它');
    }
  });
});

/* 色碼 → 顏色名（亮暗不分） */
const HUES = [['紅', C.Red, C.red], ['黃', C.Yel, C.yel], ['綠', C.Grn, C.grn]];
const hueOf = (code) => (HUES.find(([, ...codes]) => codes.includes(code)) || ['（沒有顏色）'])[0];
/* 印給人看的顏色：綠黃紅照名字；256 色照號碼（208 是橙，C 那一張表沒有橙）；別的照原樣去掉 ESC */
function hueName(code) {
  if (hueOf(code) !== '（沒有顏色）') return hueOf(code);
  const n = (code.match(/^.\[38;5;([0-9]+)m$/) || [])[1];
  if (n) return n === '208' ? '橙（256 色第 208 號）' : '256 色第 ' + n + ' 號';
  return code ? '色碼「' + code.slice(1) + '」' : '沒有顏色';
}
/* 那一段字前面最後一個色碼；沒有回空字串 */
function codeBefore(line, mark) {
  const at = line.indexOf(mark);
  const from = at < 0 ? -1 : line.lastIndexOf(ESC, at);
  return from < 0 ? '' : line.slice(from, line.indexOf('m', from) + 1);
}
/* 在 cols × rows 的終端畫儀表板（含色碼）；budget 為真時照行動選單佔的行數畫。畫完還原成 100 × 44 */
function dashAt(cols, rows, state, budget = false) {
  fixTerm(cols, rows);
  syncW();
  try {
    const dash = budget ? header(state, menuBudget(visibleActions(state).length, true, ACT_TAG_ROWS)) : header(state);
    return { dash, width: U.screenW };
  } finally {
    fixTerm(100, 44);
    syncW();
  }
}
const riskLine = (lines) => lines.find((line) => strip(line).startsWith('  風險 '));
/* 安全債 0、29.9、30、49.9、50、69.9、70、120 各畫一次（揭露過），回風險那一行 */
async function riskLines() {
  const out = [];
  for (const debt of [0, 29.9, 30, 49.9, 50, 69.9, 70, 120]) {
    out.push([debt, riskLine(dashAt(100, 44, await makeState({ cap: 25, alignSeen: true, riskSeen: true, debt })).dash)]);
  }
  return out;
}

describe('揭露之後，風險那一行的安全債', () => {
  test('B5 揭露之後，儀表板的安全債只印三個字、後面不接數', async () => {
    for (const [debt, risk] of await riskLines()) {
      assert.ok(risk && strip(risk).includes('安全債'), `安全債 ${debt}：風險那一行該有「安全債」，實際是「${risk && strip(risk)}」`);
      assert.doesNotMatch(strip(risk), /安全債\s*[-+−]?\s*[0-9]/, `安全債 ${debt}：風險那一行的安全債後面不該接數字，實際是「${strip(risk).trim()}」`);
    }
  });

  test('B6 儀表板安全債的顏色照 30／50／70 分四段：綠、黃、橙、紅', async () => {
    const lines = await riskLines();
    const codes = lines.map(([, risk]) => codeBefore(risk, '安全債'));
    for (let k = 0; k < codes.length; k += 2) {
      assert.equal(codes[k], codes[k + 1],
        `安全債 ${lines[k][0]} 與 ${lines[k + 1][0]} 是同一段，顏色該一樣，實際是「${hueName(codes[k])}」與「${hueName(codes[k + 1])}」`);
    }
    assert.equal(hueOf(codes[0]), '綠', '安全債不到 30 該是綠的，實際是「' + hueName(codes[0]) + '」');
    assert.equal(hueOf(codes[2]), '黃', '安全債 30 到 50 該是黃的，實際是「' + hueName(codes[2]) + '」');
    assert.equal(hueOf(codes[6]), '紅', '安全債 70 以上該是紅的，實際是「' + hueName(codes[6]) + '」');
    assert.ok(codes[4].startsWith(ESC) && codes[4] !== C.reset && hueOf(codes[4]) === '（沒有顏色）',
      '安全債 50 到 70 該是橙（綠黃紅以外的第四種顏色），實際是「' + hueName(codes[4]) + '」');
    assert.equal(new Set([codes[0], codes[2], codes[4], codes[6]]).size, 4,
      '四段該是四個顏色，實際是「' + [0, 2, 4, 6].map((k) => hueName(codes[k])).join('」「') + '」');
  });

  test('B7 46 欄：風險那一行多了安全債也不超寬、民意的字不被截', async () => {
    for (const over of [{ risk: 5 }, { risk: 90 }, { risk: 90, takeoff: true }]) {
      const drawn = dashAt(46, 44, await makeState({ cap: 25, alignSeen: true, riskSeen: true, ...over }));
      const plain = strip(riskLine(drawn.dash));
      assert.ok(displayWidth(plain) <= drawn.width, `46 欄：風險那一行 ${displayWidth(plain)} 欄（上限 ${drawn.width}）：${plain}`);
      assert.ok(plain.includes('安全債') && plain.trimEnd().endsWith('焦慮'), '46 欄：風險那一行被截了：' + plain);
    }
  });

  test('B8 22～60 列：多了安全債，儀表板不多一行、核心狀態都在', async () => {
    /* 畫面上的行：一個元素裡夾著換行，paint() 也照換行畫成兩行 */
    const rowsOf = (dash) => dash.flatMap((line) => line.split(NL));
    for (const cols of [46, 100]) {
      for (const rows of [22, 24, 26, 30, 36, 44, 60]) {
        const before = rowsOf(dashAt(cols, rows, await makeState({ cap: 25, alignSeen: true }), true).dash);
        const after = rowsOf(dashAt(cols, rows, await makeState({ cap: 25, alignSeen: true, riskSeen: true }), true).dash);
        assert.equal(after.length, before.length,
          `${cols} 欄 ${rows} 列：多了安全債，儀表板該一樣多行，實際揭露前 ${before.length} 行、揭露後 ${after.length} 行（照換行切開數）`);
        const text = after.map((line) => strip(line)).join(NL);
        for (const key of ['資金', '能力', '對齊', '民意', '安全債']) assert.ok(text.includes(key), `${cols} 欄 ${rows} 列：揭露之後儀表板少了「${key}」`);
      }
    }
  });
});
