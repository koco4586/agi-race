import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, fixTerm } from '../helpers.mjs';

/*
 * 窄版選單上游標停著的那一項，放不下的字由右往左滾：每一個時刻畫出來的是哪一幀。
 * 用滾的、不折行，是因為多出來的一行會讓 paint() 從上面砍掉儀表板；所以滾的時候行數、寬度、別的列都不能動。
 * 一停上去名字就完整；先停一下才動、一格一欄、到尾巴停一下再跳回，讓人讀得完開頭與結尾；
 * 游標那一列先滾完，說明才一行一行輪：一起滾的話，讀完名字要讀說明還得等它繞回來。
 * 無人值守沒有人在看、也不讀鍵，一個計時器都不掛。
 * 規則寫在 MAINTENANCE『版面規則』。這一支只檢查一幀畫什麼（sliceCols、scrollPlan、scrollAt 與 menuLines 的第四個參數），
 * 不碰計時器；互動的 select 什麼時候掛、什麼時候清計時器，在 test/contract/menu-scroll.test.mjs。
 *
 *   SF1a  切出來的就是那幾欄的原字，剛好 width 欄
 *   SF1b  切出來的每一個字樣式跟原來一樣
 *   SF2a  停住 0.8 秒、一格 0.15 秒、尾巴停 1.4 秒
 *   SF2b  游標那一列怎麼走：停住、一格一欄、尾巴停、跳回開頭
 *   SF2d  說明一行一行輪
 *   SF2e  名字放不下、接成一串放得下的那一列不輪
 *   SF3a  一停上去那一幀
 *   SF3c  名字放得下的那一列從原來那一欄接著滾
 *   SF3e  灰項跟可選項一樣滾，整串同一個灰
 *   SF3f  矮終端沒畫出來的說明不輪
 *   SF3g  滾的時候版面不變：不加行、別的列不動、不超過版面寬
 *   SF4   無人值守不掛計時器
 *
 * 前提：這一檔先 enableAuto()——SF4 要無人值守的 select，而 AUTO 是 util.mjs 載入那一刻就定的；
 * menuLines 在無人值守下照樣畫。版面固定 46×24（fixTerm），SF3f 暫時換成 46×30。
 * SF2 拿手寫的計畫（{ white, tags }）餵 scrollAt，不經 scrollPlan；SF3 的計畫從 scrollPlan 來。
 * 「放得下的不滾」在 select 那一層檢查（menu-scroll.test.mjs#MS2c）：scrollAt 這一層把它改壞，是停不下來，不是紅。
 */

enableAuto();
fixTerm(46, 24);
const U = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
U.syncW();
const { C, ESC, displayWidth, strip } = U;
const { SCROLL_DELAY_MS, SCROLL_HOLD_MS, SCROLL_STEP_MS, scrollAt, scrollPlan, setScrollClock, sliceCols } = T;
const DELAY = SCROLL_DELAY_MS;
const STEP = SCROLL_STEP_MS;
const HOLD = SCROLL_HOLD_MS;
/* 第一次動的時刻：停住 DELAY 之後再一格 */
const FIRST = DELAY + STEP;

/* 一張計畫在 [0, until) 之間每一次畫面會變的時刻（含 0），照 scrollAt 的 next 走 */
function changes(plan, until) {
  const times = [0];
  for (let ms = 0; ms < until;) {
    const next = scrollAt(plan, ms).next;
    if (next === Infinity || next >= until) break;
    times.push(next);
    ms = next;
  }
  return times;
}

/* 訊息用的幾支 */
const redraw = (ms) => (ms === Infinity ? '不再重畫' : '在 ' + ms + ' 毫秒重畫');
const listed = (bad) => bad.slice(0, 5).join('；') + (bad.length > 5 ? '；……共 ' + bad.length + ' 處' : '');
const colText = (off) => (off === null ? '不滾' : '第 ' + off + ' 欄');
/* scrollAt 的結果寫成一句：游標那一列與說明每一行各在第幾欄 */
const cellsText = (white, tags) =>
  ['游標那一列' + colText(white), ...tags.map((off, k) => '說明第 ' + (k + 1) + ' 行' + colText(off))].join('、');
/* 一行跟該有的樣子差在哪：看得見的字不同印看得見的字，只差色碼印原始字串 */
function differ(got, want) {
  const plain = strip(got ?? '').trimEnd() !== strip(want ?? '').trimEnd();
  const show = (line) => (plain ? strip(line ?? '').trimEnd() : JSON.stringify(line));
  return '「' + show(got) + '」，該是「' + show(want) + '」';
}
/* 一串字裡每一個看得見的字：從哪一欄起、什麼字、當下生效的樣式（上一次還原之後接起來的色碼） */
function stylesOf(text) {
  const cells = [];
  let style = '';
  let col = 0;
  for (let at = 0; at < text.length;) {
    if (text[at] === ESC) {
      const end = text.indexOf('m', at);
      const code = text.slice(at, end + 1);
      style = code === C.reset ? '' : style + code;
      at = end + 1;
      continue;
    }
    const ch = String.fromCodePoint(text.codePointAt(at));
    cells.push({ ch, col, style });
    col += displayWidth(ch);
    at += ch.length;
  }
  return cells;
}
const styleName = (style) => [[C.bold, '加粗'], [C.Cyn, '青色']].filter(([code]) => style.includes(code))
  .map(([, word]) => word).join('、') || '沒有樣式';
/* 兩幀第一個不一樣的地方寫成一句；一樣回空字串 */
function frameDiff(got, want) {
  if (got.length !== want.length) return got.length + ' 行，該是 ' + want.length + ' 行';
  const n = got.findIndex((line, row) => line !== want[row]);
  return n < 0 ? '' : '第 ' + (n + 1) + ' 行是' + differ(got[n], want[n]);
}
/* 照時刻表核 scrollAt：每一列是 [時刻, 那一刻是什麼, 游標那一列的欄, 說明每一行的欄…]，回對不上的那幾刻 */
function wrongCells(plan, moments) {
  const bad = [];
  for (const [ms, what, white, ...tags] of moments) {
    const at = scrollAt(plan, ms);
    if (JSON.stringify([at.white, at.tags]) === JSON.stringify([white, tags])) continue;
    bad.push(ms + ' 毫秒（' + what + '）' + cellsText(at.white, at.tags) + '，該是' + cellsText(white, tags));
  }
  return bad;
}
/* 照表核下一次重畫的時刻：每一列是 [時刻, 那一刻是什麼, 下一次重畫該在]，回對不上的那幾刻 */
function wrongNext(plan, moments) {
  return moments.filter(([ms, , want]) => scrollAt(plan, ms).next !== want)
    .map(([ms, what, want]) => what + '（' + ms + ' 毫秒）之後' + redraw(scrollAt(plan, ms).next) + '，該' + redraw(want));
}

describe('SF1 sliceCols', () => {
  test('SF1a 切出來的就是那幾欄的原字：不加「…」，切到半個字或不夠長就補空白', () => {
    const cases = [['abcdef', 2, 3, 'cde'], ['中文字', 1, 4, ' 文 '], ['ab', 0, 5, 'ab   ']];
    const wrong = cases.filter(([text, from, width, want]) => sliceCols(text, from, width) !== want)
      .map(([text, from, width, want]) =>
        '「' + text + '」從第 ' + from + ' 欄起取 ' + width + ' 欄是「' + sliceCols(text, from, width) + '」，該是「' + want + '」');
    assert.deepEqual(wrong, [], wrong.join('；'));
    const mixed = '推出產品、規模變現  資金 +++ · 安全債 + · 風險曝光升高';
    const off = [];
    for (let from = 0; from <= displayWidth(mixed) - 36; from++) {
      const width = displayWidth(sliceCols(mixed, from, 36));
      if (width !== 36) off.push('從第 ' + from + ' 欄起是 ' + width + ' 欄');
    }
    assert.deepEqual(off, [], '中英混排的一串取 36 欄，切出來不是 36 欄：' + listed(off));
  });
  test('SF1b 切出來的每一個字樣式跟原來一樣：加粗、顏色接得上', () => {
    const text = C.bold + '名字' + C.reset + C.Cyn + ' 提示很長很長';
    const source = stylesOf(text);
    const bad = [];
    for (const [from, width] of [[0, 2], [2, 5], [5, 4]]) {
      const want = source.filter((cell) => cell.col >= from && cell.col + displayWidth(cell.ch) <= from + width);
      const got = stylesOf(sliceCols(text, from, width));
      const seen = got.map((cell) => cell.ch).join('');
      if (seen !== want.map((cell) => cell.ch).join('')) {
        bad.push('從第 ' + from + ' 欄起取 ' + width + ' 欄，看得見的是「' + seen + '」，該是「' + want.map((cell) => cell.ch).join('') + '」');
        continue;
      }
      got.forEach((cell, k) => {
        if (cell.style !== want[k].style) {
          bad.push('從第 ' + from + ' 欄起取 ' + width + ' 欄，「' + cell.ch + '」是' + styleName(cell.style) + '，該是' + styleName(want[k].style));
        }
      });
    }
    assert.deepEqual(bad, [], '帶色碼的一串（名字加粗、提示青色）切出來樣式跑掉了：' + bad.join('；'));
  });
});

describe('SF2 scrollAt 的時間表', () => {
  test('SF2a 停住 0.8 秒、一格 0.15 秒、尾巴停 1.4 秒', () => {
    assert.deepEqual([DELAY, STEP, HOLD], [800, 150, 1400],
      '停住、一格、尾巴停是 ' + [DELAY, STEP, HOLD].join('、') + ' 毫秒，該是 800、150、1400');
  });
  test('SF2b 游標那一列停 0.8 秒再一格才動，一格一欄往左，尾巴停 1.4 秒跳回開頭', () => {
    const plan = { white: 5, tags: [null] };
    const back = DELAY + 5 * STEP + HOLD;
    const cells = wrongCells(plan, [
      [0, '剛停上去', 0, null],
      [FIRST - 1, '第一格的前一毫秒', 0, null],
      [FIRST, '第一格', 1, null],
      [DELAY + 5 * STEP, '到尾巴', 5, null],
      [back - 1, '尾巴停完的前一毫秒', 5, null],
      [back, '跳回開頭', 0, null],
    ]);
    assert.deepEqual(cells, [], '游標那一列要滾 5 欄：' + cells.join('；'));
    const next = wrongNext(plan, [[0, '剛停上去', FIRST], [back, '跳回開頭', back + FIRST]]);
    assert.deepEqual(next, [], '游標那一列要滾 5 欄：' + next.join('；'));
  });
  test('SF2d 說明一行一行輪：前一行滾完、停完，下一行才動', () => {
    const plan = { white: null, tags: [2, 3] };
    const firstEnd = DELAY + 2 * STEP + HOLD;
    const cells = wrongCells(plan, [
      [FIRST, '第一行的第一格', null, 1, 0],
      [firstEnd - 1, '第一行尾巴停完的前一毫秒', null, 2, 0],
      [firstEnd, '第一行跳回開頭', null, 0, 0],
      [firstEnd + STEP, '第二行的第一格', null, 0, 1],
    ]);
    assert.deepEqual(cells, [], '說明兩行各要滾 2、3 欄：' + cells.join('；'));
  });
  test('SF2e 名字放不下、接成一串放得下的那一列不輪，說明照樣 0.95 秒開始', () => {
    const plan = { white: 0, tags: [3] };
    const next = wrongNext(plan, [[0, '剛停上去', FIRST]]);
    assert.deepEqual(next, [], '游標那一列不用滾、說明要滾 3 欄：' + next.join('；'));
    const cells = wrongCells(plan, [[0, '剛停上去', 0, 0], [FIRST, '說明的第一格', 0, 1]]);
    assert.deepEqual(cells, [], '游標那一列不用滾、說明要滾 3 欄：' + cells.join('；'));
    /* 這一列真的拿去輪的話，scrollAt 在這一張計畫上找不到會變的時刻、停不下來：上面兩個斷言先紅，走不到這裡 */
    const alone = scrollAt({ white: 0, tags: [null] }, 0).next;
    assert.equal(alone, Infinity, '游標那一列不用滾、說明放得下：剛停上去之後' + redraw(alone) + '，該不再重畫');
  });
});

describe('SF3 menuLines 的每一幀', () => {
  const opts = { header: () => ['頁頭'], title: '你要怎麼做？', allowQuit: false };
  const items = [
    { label: '推出產品、規模變現', hint: '資金 +++ · 安全債 + · 風險曝光升高',
      tag: '現在的客戶，每一家都有一份合約、一個窗口、一個你們叫得出的名字。', value: 0 },
    { label: '擴建算力叢集', hint: '$39B  算力約 +6 · 維運成本上升', tag: '短說明', value: 1 },
    { label: '查看資訊', hint: '對手 · 團隊 · 時間線 · 說明 · 考據（不消耗時間）', value: 2 },
    { label: '短', hint: '短', tag: ['第一行說明放不下，要等白色那一列滾完才輪到它慢慢滾過去。', '第二行也放不下，輪在第一行後面。'], value: 3 },
    { label: '募集新一輪資金', disabled: true, reason: '董事會信心太低，沒人願意投', tag: '灰項的說明' },
  ];
  const cursorAt = (lines) => lines.findIndex((line) => strip(line).includes('❯'));

  test('SF3a 一停上去：名字放得下的照沒滾的樣子，放不下的只換游標那一列', () => {
    const bad = [];
    items.forEach((it, idx) => {
      const still = T.menuLines(opts, items, idx);
      const first = T.menuLines(opts, items, idx, scrollAt(scrollPlan(opts, items, idx), 0));
      const row = cursorAt(still);
      const longName = displayWidth(it.label) > U.labelWidth();
      first.forEach((line, n) => {
        if (n === row && longName) {
          if (!strip(line).includes(it.label)) bad.push('「' + it.label + '」游標那一列是「' + strip(line).trim() + '」，名字不完整');
        } else if (line !== still[n]) bad.push('「' + it.label + '」第 ' + (n + 1) + ' 行是' + differ(line, still[n]));
      });
    });
    assert.deepEqual(bad, [], '一停上去那一幀：' + listed(bad));
  });
  test('SF3c 名字放得下的那一列從原來那一欄接著滾，第一格只往左一欄', () => {
    const colOf = (row, word) => displayWidth(row.slice(0, row.indexOf(word)));
    for (const [idx, word] of [[1, '$39B'], [2, '對手']]) {
      const label = items[idx].label;
      const still = T.menuLines(opts, items, idx);
      const atStart = frameDiff(T.menuLines(opts, items, idx, { white: 0, tags: [null] }), still);
      assert.equal(atStart, '', '「' + label + '」停在第 0 欄，跟沒滾的樣子不同：' + atStart);
      const lines = T.menuLines(opts, items, idx, { white: 1, tags: [null] });
      const from = colOf(strip(still[cursorAt(still)]), word);
      const to = colOf(strip(lines[cursorAt(lines)]), word);
      assert.equal(to, from - 1,
        '「' + label + '」滾第一格，提示的「' + word + '」從第 ' + from + ' 欄移到第 ' + to + ' 欄，該往左一欄到第 ' + (from - 1) + ' 欄');
    }
  });
  test('SF3e 灰項滾的是名字接「✗ 理由」那一串，整串同一個灰、不加粗', () => {
    const plan = scrollPlan(opts, items, 4);
    assert.ok(plan.white > 0, '測試用的灰項要放不下才滾得起來，scrollPlan 回傳的是游標那一列' + colText(plan.white));
    const lines = T.menuLines(opts, items, 4, { white: plan.white, tags: [null] });
    const raw = lines[cursorAt(lines)];
    assert.ok(strip(raw).endsWith('沒人願意投'), '灰項滾到尾巴（第 ' + plan.white + ' 欄），游標那一列 ' + displayWidth(raw) +
      ' 欄、是「' + strip(raw) + '」，該剛好以理由的結尾「沒人願意投」收尾');
    assert.ok(!raw.includes(C.bold), '灰項滾動的那一列加粗了（加粗只給可選項的名字）');
    assert.ok(!raw.includes(C.Cyn), '灰項滾動的那一列上了青色（青色是可選項的游標那一列）');
  });
  test('SF3f 矮終端的行動選單不畫說明，那幾行也不輪', () => {
    const compact = { compact: true, titleOptional: true, title: '這一季' };
    const short = scrollPlan(compact, items, 0).tags;
    assert.deepEqual(short, [], '46×24 的行動選單不畫說明，scrollPlan 卻排了 ' + short.length + ' 行說明要輪');
    fixTerm(46, 30);
    try {
      U.syncW();
      const tall = scrollPlan(compact, items, 0).tags;
      assert.equal(tall.length, 1, '46×30 的行動選單照畫說明，scrollPlan 排了 ' + tall.length + ' 行說明要輪，該是 1 行');
    } finally {
      fixTerm(46, 24);
      U.syncW();
    }
  });
  test('SF3g 滾到哪一格都不加行、別的列不動、每一行不超過版面寬', () => {
    const grew = [];
    const moved = [];
    const wide = [];
    items.forEach((it, idx) => {
      const plan = scrollPlan(opts, items, idx);
      const still = T.menuLines(opts, items, idx);
      const row = cursorAt(still);
      const last = row + plan.tags.length;
      for (const ms of changes(plan, 40000)) {
        const lines = T.menuLines(opts, items, idx, scrollAt(plan, ms));
        const where = '「' + it.label + '」' + ms + ' 毫秒';
        if (lines.length !== still.length) grew.push(where + '畫了 ' + lines.length + ' 行，沒滾時 ' + still.length + ' 行');
        lines.forEach((line, n) => {
          const width = displayWidth(line);
          if (width > U.screenW) wide.push(where + '第 ' + (n + 1) + ' 行 ' + width + ' 欄');
          if ((n < row || n > last) && line !== still[n]) moved.push(where + '第 ' + (n + 1) + ' 行是' + differ(line, still[n]));
        });
      }
    });
    assert.deepEqual(grew, [], '滾的時候行數變了：' + listed(grew));
    assert.deepEqual(moved, [], '滾的時候游標那一列與說明以外的列動了：' + listed(moved));
    assert.deepEqual(wide, [], '滾的時候有一行超過版面寬 ' + U.screenW + ' 欄：' + listed(wide));
  });
});

describe('SF4 無人值守', () => {
  test('SF4 無人值守的 select 不掛計時器', async () => {
    let armed = 0;
    setScrollClock({ now: () => 0, setTimeout: () => { armed++; return 1; }, clearTimeout: () => {} });
    try {
      await T.select({ title: '你要怎麼做？', items: [{ label: '推出產品、規模變現', hint: '資金 +++ · 安全債 + · 風險曝光升高', value: 'x' }] });
    } finally {
      setScrollClock(null);
    }
    assert.equal(armed, 0, '無人值守的 select 掛了 ' + armed + ' 個計時器');
  });
});
