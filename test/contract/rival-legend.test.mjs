import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 對手頁的圖例、Signatory 那一行、長明的標籤，與儀表板上對手的落差。
 *
 *   W1  對手頁每一頁標題底下一行圖例（rivals.mjs 的 RIVAL_LEGEND）
 *   W3  Signatory 好感那一行底下一行 SIG_NOTE：對齊研究上選單之前印 before、之後印 after(state)，切換的那一季就是
 *       actions.mjs 那一項 unlock 的那一季；接在好感那一行（與接上去的等級字）底下，第三級與解散不印，別家不印
 *   W4  SIG_NOTE 那幾句本身：before 不提「對齊」、寫的是開局那一項欠的分；after 照按過的次數三句挑一句（還沒回到 0、
 *       過了 0 還沒到頂、到頂了）；前兩段跟著次數走的數恰好一個，是還要按幾次或那一項現在幾分（印分數的那一型，
 *       那一項回到 0 那一季照印 0）；不跟著次數走的數是按一次的分（ALIGN_PT）或那一項的上限，到頂那一句的數是上限；
 *       哪一季都不是空的、都沒有「+0」
 *   W5  長明好感那一行的標籤是 CM_LABEL（跟「好感」同寬），別家照舊標好感
 *   W6  44 欄每一行不超寬，帶新聞的 Signatory 那一頁在 22 列與 24 列都不高過終端（填滿的那一頁第一行是空白）
 *   W2  儀表板上對手的落差跟你自己那一格同一組顏色門檻（12／25）：完整的對手清單印「落差 N」、
 *       擠成一行的對手清單名字的顏色，在門檻兩側都跟你自己那一格同一個顏色；不再印失衡的字
 *
 * 字不寫死：比 rivals.mjs 匯出的 RIVAL_LEGEND、SIG_NOTE、CM_LABEL；那幾句由 picked-words.test.mjs 的 PW1 比快照、
 * 逐字相同，只有 SIG_NOTE.after 三句裡還沒到頂的那兩句，第一個數（跟著次數走的那一個）在快照寫成 {N}、不比。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, strip, syncW } = U;
const { CM_LABEL, RIVAL_LEGEND, SIG_NOTE, relScore, rivalPages } = await import('../../src/rivals.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');

const NAMES = { helion: 'Heliacal Dynamics', changming: '長明智算', aurelian: 'Antecessor Labs',
  covenant: 'Signatory Research' };
const NEWS_CRASH = '發生事故：一次自動化交易造成兩國股市熔斷。 全球監管上升。';
const ALIGN = ACTIONS.find((act) => act.id === 'align');
const ESC = String.fromCharCode(27);

/* Heliacal 第三級、Signatory 第二級（帶最近一則新聞）、Antecessor 第一級、長明第零級（領先它 18：40 減 22）；曙光揭露 */
async function probe(over = {}, rel = {}) {
  const state = await makeState({
    cap: 40, valTier: 2, osOpen: 25, openReports: 1, acts: { align: 5 },
    marks: { cover: 5, defer: 1, invite: 3, open: 10, mend: 6 },
    rel: { helion: 3, covenant: 2, aurelian: 1, changming: 0, ...rel }, ...over,
  });
  const stats = { helion: [58.3, 31], changming: [22, 10], aurelian: [36.5, 31], covenant: [29.8, 12] };
  for (const rival of state.rivals) [rival.cap, rival.align] = stats[rival.key];
  state.dawn.revealed = true;
  state.dawn.cap = 31.2;
  state.rivalLast.covenant = { turn: 19, text: NEWS_CRASH };
  return state;
}

/* 在指定的終端尺寸下畫整頁，回傳去掉色碼的每一頁 */
function pagesAt(cols, rows, state) {
  fixTerm(cols, rows);
  syncW();
  try {
    return rivalPages(state).map((page) => page.map(strip));
  } finally {
    fixTerm(100, 44);
    syncW();
  }
}

/* 一家的區塊：從那一家的名字那一行到下一個空行，每一行去掉縮排 */
function blockRows(pages, key) {
  const lines = pages.flat();
  const at = lines.findIndex((line) => /^ {2}[★·] /.test(line) && line.includes(NAMES[key]));
  assert.ok(at >= 0, `頁上找不到 ${NAMES[key]} 那一行`);
  const block = [];
  for (let i = at; i < lines.length && lines[i].trim(); i++) block.push(lines[i].trim());
  return block;
}

/* 好感那一行：區塊裡印「N / M」或滿格的那一行（能力那一行之後的第一行，簽約中的監測格除外） */
const favorLine = (block) => block.find((row, i) => i >= 2 && !row.startsWith('監測 '));

/* 能力、對齊研究上不上選單、按過幾次的五種局（對齊研究 L1 起才上選單） */
const PROBES = [[5, false, 5], [9.9, false, 5], [10, true, 0], [40, true, 5], [40, true, 12]];

/* 46、98 欄各畫一次那五種局：回傳 { cols, cap, open, state, pages } */
async function drawn() {
  const out = [];
  for (const cols of [46, 98]) {
    for (const [cap, open, times] of PROBES) {
      const state = await probe({ cap, acts: { align: times } });
      assert.equal(Boolean(ALIGN.unlock(state)), open, `能力 ${cap}：對齊研究上不上選單跟探針想的不一樣`);
      out.push({ cols, cap, open, state, pages: pagesAt(cols, 44, state) });
    }
  }
  return out;
}

describe('對手頁的圖例、Signatory 那一行、長明的標籤與版面', () => {
  test('W1 對手頁每一頁標題底下那一行是圖例', async () => {
    for (const { cols, cap, pages } of await drawn()) {
      for (const page of pages) {
        const title = page.findIndex((line) => line.startsWith('── 對手'));
        assert.ok(title >= 0, `${cols} 欄：有一頁沒有標題`);
        assert.equal(page[title + 1], '  ' + RIVAL_LEGEND, `${cols} 欄、能力 ${cap}：標題底下那一行不是圖例`);
      }
    }
  });

  test('W3 Signatory 那一行照對齊研究上不上選單換句，只接在它好感那一行底下，第三級與解散不印', async () => {
    for (const { cols, cap, open, state, pages } of await drawn()) {
      const want = open ? SIG_NOTE.after(state) : SIG_NOTE.before;
      const other = open ? SIG_NOTE.before : SIG_NOTE.after(state);
      const covenant = blockRows(pages, 'covenant');
      assert.equal(covenant.filter((row) => row === want).length, 1, `${cols} 欄、能力 ${cap}：Signatory 那一行應該是「${want}」`);
      assert.ok(!covenant.includes(other), `${cols} 欄、能力 ${cap}：Signatory 印了另一句`);
      const at = covenant.indexOf(want);
      assert.ok(covenant.indexOf(favorLine(covenant)) < at && at <= covenant.indexOf(favorLine(covenant)) + 2,
        `${cols} 欄：那一行要接在好感那一行（與接上去的等級字）底下：${covenant.join(' | ')}`);
      for (const key of ['helion', 'aurelian', 'changming']) {
        const block = blockRows(pages, key);
        assert.ok(!block.includes(SIG_NOTE.before) && !block.includes(SIG_NOTE.after(state)),
          `${cols} 欄：${NAMES[key]} 不該印 Signatory 那一行`);
      }
    }
    for (const cols of [46, 98]) {
      for (const [what, state] of [['第三級', await probe({}, { covenant: 3 })], ['解散', await probe()]]) {
        if (what === '解散') state.rivals.find((rival) => rival.key === 'covenant').alive = false;
        const block = blockRows(pagesAt(cols, 44, state), 'covenant');
        assert.ok(!block.includes(SIG_NOTE.before) && !block.includes(SIG_NOTE.after(state)), `${cols} 欄：Signatory ${what}還印那一行`);
      }
    }
  });

  test('W4 Signatory 那幾句寫的數：跟著次數走的是要按幾次或分數，寫死的是一次幾分或上限', async () => {
    assert.ok(!SIG_NOTE.before.includes('對齊'), '對齊研究上選單之前那一句提了「對齊」：' + SIG_NOTE.before);

    /* 那幾句寫的數：沒有標記、沒有 hostile 的 Signatory 只剩對齊研究那一項 */
    const bare = await probe({ marks: {} });
    const score = (times) => relScore({ ...bare, acts: { align: times } }, 'covenant');
    const top = score(99);
    const step = score(1) - score(0);
    assert.ok(SIG_NOTE.before.includes(String(-score(0))), `開局那一項是 ${score(0)}，那一句沒寫：${SIG_NOTE.before}`);
    /*
     * after 的三句：還沒回到 0、過了 0 還沒到頂、到頂，各一句、三句不同。
     * 前兩段的句子裡恰好一個數跟著次數走，那個數是還要按幾次（到 0／到頂），或是那一項的分數（還欠幾分／已經加到幾分）；
     * 其餘的數不跟著次數走，要嘛是按一次加幾分、要嘛是那一項的上限；到頂之後那一句不跟著次數變，寫的數是上限。
     * 印分數的那一型，那一項回到 0 那一季照印 0：哪一季都不是空的、都沒有「+0」（SIG_NOTE 印的分數不帶正負號）
     */
    const shape = (text) => text.replace(/[0-9]+/g, '#');
    const nums = (text) => (text.match(/[0-9]+/g) || []).map(Number);
    const rows = [];
    for (let times = 0; times <= 12; times++) {
      const after = SIG_NOTE.after({ ...bare, acts: { align: times } });
      assert.notEqual(SIG_NOTE.before, after, `按過 ${times} 次：SIG_NOTE 兩句一樣`);
      assert.ok(typeof after === 'string' && after.trim(), `按過 ${times} 次（那一項 ${score(times)}）：after 是空的`);
      assert.ok(!/[+]0(?![0-9])/.test(after), `按過 ${times} 次：after 印了「+0」：${after}`);
      rows.push({ times, after, band: score(times) < 0 ? 0 : score(times) < top ? 1 : 2 });
    }
    const shapes = new Set(rows.map((row) => shape(row.after)));
    for (const band of [0, 1, 2]) {
      const mine = rows.filter((row) => row.band === band);
      const said = mine.map((row) => row.after).join(' / ');
      assert.ok(mine.length >= 2, `第 ${band} 段的次數不到兩個，量不出那個數`);
      assert.equal(new Set(mine.map((row) => shape(row.after))).size, 1, `第 ${band} 段不是同一句：${said}`);
      if (band === 2) {
        assert.equal(new Set(mine.map((row) => row.after)).size, 1, `到頂之後那一句還跟著次數變：${said}`);
        const wrong = nums(mine[0].after).filter((n) => n !== top);
        assert.equal(wrong.length, 0, `到頂那一句寫的數 ${wrong.join('、')} 不是那一項的上限 ${top}：${mine[0].after}`);
        continue;
      }
      const cols = nums(mine[0].after).map((_, k) => mine.map((row) => nums(row.after)[k]));
      const moving = cols.filter((col) => new Set(col).size > 1);
      assert.equal(moving.length, 1, `第 ${band} 段跟著次數走的數不是恰好一個：${said}`);
      const goal = band === 0 ? 0 : top;
      const left = (times) => { let k = 0; while (score(times + k) < goal) k++; return k; };
      const asLeft = mine.every((row, i) => moving[0][i] === left(row.times));
      const asPoints = mine.every((row, i) => moving[0][i] === Math.abs(score(row.times)));
      assert.ok(asLeft || asPoints, `第 ${band} 段那個數既不是還要按幾次、也不是那一項的分數：${said}`);
      const fixed = cols.filter((col) => new Set(col).size === 1).map((col) => col[0]);
      const stray = fixed.filter((n) => n !== step && n !== top);
      assert.equal(stray.length, 0, `第 ${band} 段寫死的數 ${stray.join('、')} 既不是按一次加的分（${step}）、也不是那一項的上限（${top}）：${mine[0].after}`);
    }
    assert.equal(shapes.size, 3, 'after 的三段有兩段是同一句');
    assert.equal(score(5), 0, '前提：按五次那一項要回到 0（探針靠它走到印 0 的那一季）');
  });

  test('W5 長明好感那一行標 CM_LABEL、跟「好感」同寬，別家照舊標好感', async () => {
    assert.equal(displayWidth(CM_LABEL), displayWidth('好感'), '長明的標籤跟「好感」不同寬，好感那一行的欄會位移');
    for (const { cols, pages } of await drawn()) {
      assert.ok(favorLine(blockRows(pages, 'changming')).startsWith(CM_LABEL + ' '), `${cols} 欄：長明那一行的標籤不是 CM_LABEL`);
      for (const key of ['helion', 'aurelian', 'covenant']) {
        assert.ok(favorLine(blockRows(pages, key)).startsWith('好感 '), `${cols} 欄：${NAMES[key]} 的標籤不是好感`);
      }
    }
  });

  test('W6 44 欄每一行不超寬，22 與 24 列每一頁都不高過終端', async () => {
    for (const { cols, pages } of await drawn()) {
      if (cols !== 46) continue;
      for (const line of pages.flat()) assert.ok(displayWidth(line) <= 44, `44 欄的頁上有一行 ${displayWidth(line)} 欄：${line}`);
    }
    /* paint() 只畫 rows - 1 行、從上面砍：頁長不超過 rows，等於 rows 的那一頁第一行是空白（狀態條最上面那一行） */
    for (const rows of [22, 24]) {
      for (const cap of [5, 40]) {
        const pages = pagesAt(46, rows, await probe({ cap }));
        for (const page of pages) {
          const lens = pages.map((one) => one.length).join(' / ');
          assert.ok(page.length <= rows, `44 欄、${rows} 列、能力 ${cap}：每頁 ${lens} 行，有一頁高過終端`);
          if (page.length === rows) assert.equal(page[0], '', `44 欄、${rows} 列：填滿終端的那一頁第一行不是空白`);
        }
      }
    }
  });
});

/* 色碼：那一段字之後緊接的那一個 ESC … m */
function codeAfter(line, mark) {
  const at = line.indexOf(mark);
  if (at < 0) return '';
  const from = at + mark.length;
  if (line[from] !== ESC) return '';
  return line.slice(from, line.indexOf('m', from) + 1);
}
/* 色碼 → 顏色名（亮暗不分） */
const HUES = [['紅', C.Red, C.red], ['黃', C.Yel, C.yel], ['綠', C.Grn, C.grn]];
const hueOf = (code) => (HUES.find(([, ...codes]) => codes.includes(code)) || ['（沒有顏色）'])[0];

describe('W2 儀表板上對手的落差', () => {
  test('W2 完整清單與擠成一行的清單：對手的落差在 12、25 兩側跟你自己那一格同一個顏色；不印失衡', async () => {
    for (const [gap, want] of [[0, '綠'], [6.5, '綠'], [12, '綠'], [12.1, '黃'], [18.5, '黃'], [25, '黃'], [25.1, '紅'], [31, '紅']]) {
      const state = await makeState({ cap: 60, alignSeen: true, riskSeen: true });
      state.align = 60 - gap;
      const rival = state.rivals.find((one) => one.key === 'helion');
      [rival.cap, rival.align] = [50, 50 - gap];

      fixTerm(98, 44);
      syncW();
      let full;
      let tight;
      try {
        full = header(state);
        fixTerm(98, 30);
        syncW();
        tight = header(state);
      } finally {
        fixTerm(100, 44);
        syncW();
      }
      const mine = full.find((line) => strip(line).startsWith('  對齊 ') && strip(line).includes('落差 '));
      assert.ok(mine, `落差 ${gap}：儀表板上找不到你自己的落差那一格`);
      assert.equal(hueOf(codeAfter(mine, '落差 ')), want, `落差 ${gap}：你自己那一格的顏色不對（門檻 12／25）`);

      const row = full.find((line) => strip(line).includes(rival.name));
      assert.ok(row, `落差 ${gap}：完整的對手清單裡找不到 ${rival.name}`);
      assert.ok(strip(row).includes('落差 '), `落差 ${gap}：對手那一列沒有印落差：${strip(row)}`);
      assert.ok(!/失衡|平衡/.test(strip(row)), `落差 ${gap}：對手那一列還印失衡的字：${strip(row)}`);
      assert.equal(hueOf(codeAfter(row, '落差 ')), want, `落差 ${gap}：完整清單裡對手的顏色跟你自己那一格不同`);

      const line = tight.find((one) => strip(one).startsWith('  對手 '));
      assert.ok(line, `落差 ${gap}：30 列的儀表板沒有擠成一行的對手清單`);
      const first = rival.name.split(' ')[0];
      const code = line.slice(line.lastIndexOf(ESC, line.indexOf(first)), line.indexOf(first));
      assert.equal(hueOf(code), want, `落差 ${gap}：擠成一行的清單裡 ${first} 的顏色跟你自己那一格不同`);
    }
  });
});
