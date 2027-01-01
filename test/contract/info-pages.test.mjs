import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 沒有選項的頁弱化，以及那個國家計畫第一份簡報的深紅框。
 *
 * 檢查的是：
 *   弱化        eventScreen 畫的、不帶框的頁：kicker 沒有 ◆、不上色、不加粗；標題白字不加粗；內文跟決定頁同一種白字；
 *               效果行照 e.color；真實人物那一行白字與考據行不動。去色碼之後只差 kicker 前面的「◆ 」，行數相同
 *   不動的頁     帶框的頁（金框、彩虹框、深紅框）走 eventScreen 跟不帶旗標的 eventLines 逐字相同；
 *               決定頁（事故「你要怎麼處理？」的兩條路、choiceEvent）還有 ◆ 與粗體白標題
 *   深紅框       跟金框同形、C.red 不加粗；金框的輸出逐位元不變；--ascii 下框線與 ⬢ 換成 ASCII
 *   第一份簡報    深紅框、kicker 是歷史級、kicker 與效果行用 C.red 不加粗；效果行寫揭露那一季解鎖的兩個行動，
 *               共管那一行跟 ACTION_ACCORD.unlock 同一條、不印門檻數字（推不動時是行動名接缺什麼的一行）；
 *               除了 reportLevel 與時間線一項不動 state、
 *               不抽亂數。第二、三份沒有框、只弱化，效果行仍是 C.Red
 *   時間線       第一份記成 crimson、佔 6 行，第二、三份記成 dawn
 *   寬度         44 與 96 欄：第一份簡報、弱化的頁、含 crimson 的時間線那一頁，沒有一行超寬
 *
 * 這一檔不能 enableAuto()：AUTO 下 out() 是空操作、select() 自己選，畫面一行都收不到。
 */

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng, wrap } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { clampAll } = await import('../../src/derive.mjs');
const { statusStrip } = await import('../../src/dashboard.mjs');
const { eventLines, eventScreen } = await import('../../src/screens.mjs');
const { incidentHead } = await import('../../src/incidents.mjs');
const { choiceEvent } = await import('../../src/events.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { alignUnlockPage, redteamUnlockPage } = await import('../../src/safety.mjs');
const { dawnReport, dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { ACTION_ACCORD } = await import('../../src/storylines/accord.mjs');
const { tlPageLines, tlRowH } = await import('../../src/timeline.mjs');

T.setNoPause(true);

const DISCLAIMER = '本遊戲中現實人物的對白與情節均屬虛構';
/* 共管推不動、缺公信力那一行：行動名接門檻一句，以這一句收尾 */
const STALLED = '公信力還不夠，你的聲音不會被聽見。';

/* 一頁不帶框、沒有選項的頁。內文夠長，最窄的版面上會折成好幾行；帶 real 與考據。 */
const PLAIN = {
  kicker: '測試 · 純資訊頁',
  title: '一頁沒有選項的頁',
  body: ['第一段內文。' + '這一段刻意寫長，好讓它在最窄的版面上折成好幾行。'.repeat(3), '', '第二段內文。'],
  fx: ['效果行'],
  real: true,
  ref: '考據行',
  color: C.Yel,
};

/* 在指定的終端尺寸下跑 fn，跑完還原成 100 × 44。 */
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

/* 把 fn 畫出來的每一行收起來。 */
async function capture(fn) {
  T.capBegin();
  let lines = [];
  try {
    await fn();
  } finally {
    lines = T.capEnd(null);
  }
  return lines;
}

const tick = () => new Promise((done) => setTimeout(done, 1));

/* 驅動一個會停在 select() 的畫面：回傳選單剛出現時畫的行，再用數字鍵把它收掉。 */
async function openedLines(fn) {
  T.capBegin();
  let done = false;
  const settle = () => { done = true; };
  const run = Promise.resolve().then(fn).then(settle, settle);
  for (let i = 0; i < 40 && !done; i++) await tick();
  const opened = T.capEnd(null);
  T.capBegin();
  for (let i = 0; i < 90 && !done; i++) {
    const key = String(1 + i % 3);
    process.stdin.emit('keypress', key, { name: key });
    await tick();
  }
  T.capEnd(null);
  process.stdin.removeAllListeners('keypress');
  await run;
  return opened;
}

/* 國家計畫已經揭露、能力停在 cap 的一局。先收進定義域，dawnReport 最後那一次 clampAll 才不會改到別的欄位。 */
async function dawnState(cap, over = {}) {
  const state = await makeState({ cap: 30, ...over });
  state.dawn.revealed = true;
  state.dawn.cap = cap;
  clampAll(state);
  return state;
}

/* 96 欄、一頁放得下的終端上跑一次 dawnReport，回傳畫出來的每一行。 */
const drawReport = (state) => atTerm(98, 200, () => capture(() => dawnReport(state)));

/* 公信力 37 / 38 × 共管進度 99 / 100。對齊 74 / 76、信任 0、沒有事故，公信力剛好是對齊的一半；能力 40（共管要 L4）。 */
const ACCORD_PROBES = [[74, 99], [76, 99], [74, 100], [76, 100]]
  .map(([align, accord]) => ({ align, accord, cap: 40, trust: 0, incidents: 0, coverups: 0, openReports: 0 }));

describe('純資訊頁弱化', () => {
  test('eventScreen 把沒有框的資訊頁畫成弱化的樣子：kicker 沒有 ◆、不上色，kicker 與標題都不加粗', async () => {
    const state = await makeState();
    await atTerm(100, 200, async () => {
      const head = statusStrip(state);
      const drawn = (await capture(() => eventScreen(state, PLAIN, {}))).slice(head.length);
      const kicker = drawn[1];
      assert.ok(strip(kicker).includes(PLAIN.kicker), `第二行不是 kicker：${JSON.stringify(kicker)}`);
      assert.ok(!kicker.includes('◆'), `kicker 還有 ◆：${JSON.stringify(kicker)}`);
      assert.ok(!kicker.includes(C.bold), `kicker 還是粗體：${JSON.stringify(kicker)}`);
      const expected = [
        '', '  ' + C.reset + PLAIN.kicker,
        '', '  ' + C.Wht + PLAIN.title + C.reset,
        '', ...PLAIN.body.flatMap((para) => wrap(para, U.screenW - 6)).map((row) => '   ' + C.reset + row),
        '', ...PLAIN.fx.map((row) => '   ' + PLAIN.color + row + C.reset),
        '', '   ' + C.Wht + DISCLAIMER + C.reset,
        ...wrap('考據　' + PLAIN.ref, U.screenW - 8).map((row) => '   ' + C.gray + row + C.reset),
      ];
      assert.deepEqual(drawn, expected);
    });
  });

  test('同一頁帶旗標與不帶旗標：去色碼之後只差 kicker 前面的「◆ 」，行數相同', async () => {
    const state = await makeState();
    for (const [name, page] of [['測試頁', PLAIN], ['對齊研究', alignUnlockPage()], ['紅隊演練', redteamUnlockPage()]]) {
      const dimmed = eventLines(page, state, {}, true).map(strip);
      const plain = eventLines(page, state, {}).map(strip);
      assert.ok(plain[1].includes('◆ '), `${name}：不帶旗標的 kicker 應該有 ◆`);
      const expected = plain.slice();
      expected[1] = plain[1].replace('◆ ', '');
      assert.deepEqual(dimmed, expected, `${name}：弱化只准拿掉 kicker 前面的「◆ 」`);
    }
  });
});

describe('不弱化的頁', () => {
  const FRAMED = [
    ['金框', { ...PLAIN, gold: true, color: C.gold }],
    ['彩虹框', { ...PLAIN, rainbow: true, color: C.Mag }],
    ['深紅框', { ...PLAIN, crimson: true, color: C.red }],
  ];

  test('帶框的頁走 eventScreen，跟不帶旗標的 eventLines 逐字相同（含色碼）', async () => {
    const state = await makeState();
    await atTerm(100, 200, async () => {
      for (const [name, page] of FRAMED) {
        const head = statusStrip(state);
        const drawn = await capture(() => eventScreen(state, page, {}));
        assert.deepEqual(drawn, head.concat(eventLines(page, state, {})), `${name}的頁被弱化了`);
      }
    });
  });

  const STORY = {
    kicker: '事故 · 嚴重', title: '一件嚴重的事故',
    body: ['事故的敘事，寫得夠長，矮終端上放不進選單上面。'.repeat(6)], fx: ['效果行'], color: C.Yel,
  };
  const KICKER = '  ' + STORY.color + C.bold + '◆ ' + STORY.kicker + C.reset;
  const TITLE = '  ' + C.bold + C.Wht + STORY.title + C.reset;

  test('事故放得下：選單上面那一段有 ◆ 與粗體白標題', async () => {
    const state = await makeState();
    await atTerm(100, 200, () => {
      const { head, pageFirst } = incidentHead(state, STORY, 3);
      assert.equal(pageFirst, null, '200 列的終端應該放得下，探針壞了');
      const lines = head();
      assert.ok(lines.includes(KICKER), 'kicker 不是 ◆ 加粗：' + JSON.stringify(lines.slice(0, 6)));
      assert.ok(lines.includes(TITLE), '標題不是粗體白字：' + JSON.stringify(lines.slice(0, 6)));
    });
  });

  test('事故放不下：先翻的那一頁與選單上自己畫的四行，都有 ◆ 與粗體白標題', async () => {
    const state = await makeState();
    await atTerm(100, 24, () => {
      const { head, pageFirst } = incidentHead(state, STORY, 3);
      assert.ok(pageFirst, '24 列的終端應該放不下，探針壞了');
      assert.deepEqual(head().slice(-4), ['', KICKER, '', TITLE]);
      assert.ok(pageFirst.includes(KICKER), '先翻的那一頁 kicker 被弱化了');
      assert.ok(pageFirst.includes(TITLE), '先翻的那一頁標題被弱化了');
    });
  });

  test('choiceEvent：選單上面那一頁有 ◆ 與粗體白標題', async () => {
    const state = await makeState({ cap: 60, money: 5e9 });
    const event = MINOR[0];
    const title = typeof event.t === 'function' ? event.t(state, {}) : event.t;
    const lines = await atTerm(100, 200, () => openedLines(() => choiceEvent(state, event, {}, 'minor')));
    assert.ok(lines.length, 'choiceEvent 沒有停在選單上，探針壞了');
    const kicker = lines.find((line) => strip(line).trim().startsWith('◆ '));
    assert.ok(kicker, '選單上面那一頁沒有 ◆ 開頭的 kicker');
    assert.ok(kicker.includes(C.bold), 'kicker 不是粗體');
    assert.ok(lines.includes('  ' + C.bold + C.Wht + title + C.reset), '標題不是粗體白字');
  });
});

describe('深紅框', () => {
  const INPUT = ['⬢  那個國家計畫的第一份簡報', '第二行短'];

  test('跟金框同形：行數、每一行的字與顯示寬都相同', () => {
    for (const indent of ['  ', undefined]) {
      const gold = T.goldBox(INPUT, indent);
      const crimson = T.crimsonBox(INPUT, indent);
      assert.equal(crimson.length, gold.length);
      crimson.forEach((line, i) => {
        assert.equal(strip(line), strip(gold[i]), `第 ${i + 1} 行的字不同`);
        assert.equal(displayWidth(line), displayWidth(gold[i]), `第 ${i + 1} 行的顯示寬不同`);
      });
    }
  });

  test('框線與框裡的字都是 C.red，不加粗，沒有金色也沒有事故的亮紅', () => {
    for (const line of T.crimsonBox(INPUT, '  ')) {
      assert.ok(line.includes(C.red), '沒有 C.red：' + JSON.stringify(line));
      for (const [name, code] of [['C.bold', C.bold], ['C.gold', C.gold], ['C.Red', C.Red]]) {
        assert.ok(!line.includes(code), `有 ${name}：` + JSON.stringify(line));
      }
    }
  });

  test('金框的輸出逐位元不變', () => {
    const G = C.gold + C.bold;
    const bar = '═'.repeat(9);
    assert.deepEqual(T.goldBox(['★  標題', '第二行'], '  '), [
      '  ' + G + '╔' + bar + '╗' + C.reset,
      '  ' + G + '║ ' + C.reset + G + '★  標題' + C.reset + G + ' ║' + C.reset,
      '  ' + G + '║ ' + C.reset + G + '第二行 ' + C.reset + G + ' ║' + C.reset,
      '  ' + G + '╚' + bar + '╝' + C.reset,
    ]);
    assert.equal(T.goldBox(['★  標題'])[0], '   ' + G + '╔' + bar + '╗' + C.reset, '預設縮排是三格');
  });

  test('--ascii：畫出來沒有框線字元與 ⬢', () => {
    const written = [];
    const write = process.stdout.write;
    const was = T.SAFE;
    T.setSafe(true);
    process.stdout.write = (chunk) => { written.push(String(chunk)); return true; };
    try {
      for (const line of T.crimsonBox(INPUT, '  ')) T.out(line);
      T.flush();
    } finally {
      process.stdout.write = write;
      T.setSafe(was);
    }
    const text = written.join('');
    assert.ok(text.includes('+'), '四角沒有換成 +，探針沒有畫到框：' + JSON.stringify(text));
    for (const ch of ['╔', '╗', '═', '║', '╚', '╝', '⬢']) assert.ok(!text.includes(ch), `--ascii 下還有 ${ch}`);
  });
});

describe('那個國家計畫的三份簡報', () => {
  test('第一份：深紅框，kicker 是歷史級、保留 ◆、C.red 不加粗，效果行 C.red', async () => {
    const state = await dawnState(21);
    const open = ACTION_ACCORD.unlock(state);
    const lines = await drawReport(state);
    assert.ok(lines.some((line) => line.includes(C.red + '╔')), '第一份沒有深紅框');
    const kicker = lines.find((line) => strip(line).includes('歷史級事件'));
    assert.ok(kicker, 'kicker 沒有「歷史級事件」');
    assert.ok(kicker.includes(C.red) && kicker.includes('◆ '), 'kicker 不是 C.red 的 ◆：' + JSON.stringify(kicker));
    assert.ok(!kicker.includes(C.bold), '第一份的 kicker 加粗了（粗體 31 會變成亮紅）');
    const fx = lines.filter((line) => /全球監管對它無效|新的行動|推動全球共管協議|聲音不會被聽見|還不夠強/.test(strip(line)));
    /* 共管推得動是「新的行動」一行，推不動是行動名接缺什麼的一行 */
    assert.equal(fx.length, 3, `共管${open ? '推得動' : '推不動'}，效果行應該是三行：` + JSON.stringify(fx.map(strip)));
    for (const line of fx) assert.ok(line.startsWith('   ' + C.red), '效果行不是 C.red：' + JSON.stringify(line));
  });

  for (const [cap, lvl, fxText] of [[36, 2, '民意 -4'], [64, 3, '全球監管 -10']]) {
    test(`第 ${lvl} 份：沒有框、是弱化的純資訊頁，效果行仍是 C.Red`, async () => {
      const state = await dawnState(cap);
      const lines = await drawReport(state);
      assert.ok(!lines.some((line) => line.includes('╔')), `第 ${lvl} 份有框`);
      const kicker = lines.find((line) => strip(line).includes('國家計畫 · '));
      assert.ok(kicker, 'kicker 不見了');
      assert.ok(!kicker.includes(C.bold) && !kicker.includes('◆'), 'kicker 沒有弱化：' + JSON.stringify(kicker));
      assert.equal(strip(kicker), '  ' + dawnReportPage(state, lvl).kicker, 'kicker 的字變了');
      assert.ok(!kicker.replaceAll(C.reset, '').includes(U.ESC), 'kicker 除了 C.reset 還有別的色碼：' + JSON.stringify(kicker));
      const fx = lines.find((line) => strip(line).includes(fxText));
      assert.ok(fx && fx.startsWith('   ' + C.Red), '效果行不是 C.Red：' + JSON.stringify(fx));
    });
  }

  test('第一份的效果行：出口管制一定印；共管那一行跟 ACTION_ACCORD.unlock 同一條，不印門檻數字', async () => {
    const seen = new Set();
    for (const over of ACCORD_PROBES) {
      const state = await dawnState(21, over);
      const open = ACTION_ACCORD.unlock(state);
      seen.add(open);
      const lines = await drawReport(state);
      const page = lines.slice(lines.findIndex((line) => strip(line).includes('歷史級事件'))).map(strip);
      const where = `公信力 ${over.align / 2}、共管 ${over.accord}`;
      assert.ok(page.some((line) => line.includes('新的行動：' + ACTION_EXPORT.label)), `${where}：沒有出口管制那一行`);
      const offered = page.some((line) => line.includes('新的行動：' + ACTION_ACCORD.label));
      const stalled = page.some((line) => line.trim().startsWith(ACTION_ACCORD.label + '：') && line.trim().endsWith(STALLED));
      assert.deepEqual([offered, stalled], [open, !open], `${where}：選單上 ${open ? '有' : '沒有'}共管，頁上印的不一致`);
      assert.ok(!page.some((line) => line.includes('38')), `${where}：頁上印了門檻數字`);
    }
    assert.deepEqual([...seen].sort(), [false, true], '四組探針沒有同時探到開與不開，探針壞了');
  });

  test('第一份：除了 reportLevel 與時間線多一項，state 一欄都不動，一顆亂數都不抽', async () => {
    const state = await dawnState(21);
    const before = JSON.parse(JSON.stringify(state));
    seedRng(7);
    const expected = rand();
    seedRng(7);
    await drawReport(state);
    const got = rand();
    unseedRng();
    assert.equal(got, expected, '第一份簡報動了亂數流');
    const after = JSON.parse(JSON.stringify(state));
    assert.equal(after.dawn.reportLevel, 1);
    assert.equal(after.timeline.length, before.timeline.length + 1);
    after.dawn.reportLevel = before.dawn.reportLevel;
    after.timeline.pop();
    assert.deepEqual(after, before, '第一份簡報動到了 state');
  });
});

describe('時間線', () => {
  test('第一份記成 crimson、第二三份記成 dawn；crimson 佔 6 行，畫得出深紅框', async () => {
    const kinds = [];
    for (const cap of [21, 36, 64]) {
      const state = await dawnState(cap);
      await drawReport(state);
      kinds.push(state.timeline[state.timeline.length - 1].kind);
    }
    assert.deepEqual(kinds, ['crimson', 'dawn', 'dawn']);

    const state = await dawnState(21);
    await drawReport(state);
    const entry = state.timeline[state.timeline.length - 1];
    assert.equal(tlRowH(entry), 6);
    const lines = tlPageLines(state, [entry], 0, 1, 1);
    assert.ok(lines.some((line) => line.includes(C.red + '╔')), '時間線上沒有深紅框');
    assert.equal(lines.length - tlPageLines(state, [], 0, 1, 1).length, 6, 'crimson 那一項實際不是 6 行');
  });
});

describe('寬度', () => {
  for (const cols of [46, 98]) {
    test(`${cols - 2} 欄：第一份簡報、弱化的頁、含 crimson 的時間線那一頁沒有一行超寬`, async () => {
      const over = [];
      const probe = await dawnState(21);
      await drawReport(probe);
      const entry = probe.timeline[probe.timeline.length - 1];
      await atTerm(cols, 44, async () => {
        const pages = [['弱化的測試頁', eventLines(PLAIN, probe, {}, true)],
          ['弱化的對齊研究', eventLines(alignUnlockPage(), probe, {}, true)]];
        for (const accordProbe of ACCORD_PROBES.slice(0, 2)) {
          const state = await dawnState(21, accordProbe);
          pages.push(['第一份簡報 公信力 ' + accordProbe.align / 2,
            eventLines(dawnReportPage(state, 1), state, {}, true)]);
        }
        const rows = [{ y: 2031, q: 1, kind: 'minor', text: '一段長度接近上限的事件標題，用來把那一欄撐到最寬', note: '附註' },
          entry, { ...entry, kind: 'dawn' }];
        /* 從第四行量起：前三行是空行、標題尺、空行。標題尺在 44 欄量到 45 欄，不是這一檔檢查的東西 */
        pages.push(['時間線', tlPageLines(probe, rows, 0, 1, rows.length).slice(3)]);
        for (const [name, lines] of pages) {
          lines.forEach((line, i) => {
            const width = displayWidth(strip(line));
            if (width > U.screenW) over.push(`${name} #${i + 1}（${width} 欄）`);
          });
        }
      });
      assert.deepEqual(over, [], over.join('\n  '));
    });
  }
});
