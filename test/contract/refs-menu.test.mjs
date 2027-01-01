import { test, describe, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm } from '../helpers.mjs';

/*
 * 研究考據的兩層主題選單。
 *
 *   分組     每一組的 s 是 SHELVES 裡的一個大類，每個大類至少一組；沒有 s 的只有人物頁與起點
 *   第一層   人物頁、起點、每個大類、返回，固定這個順序；游標停在大類上時底下印它的說明
 *   第二層   最上面印大類的說明，底下是 s 為這個大類的每一組加返回，≤ 9 項（數字直選才在）
 *   退一層   返回與 q／Esc 退一層；退回來或從條目頁回來，游標停在剛才那一項
 *   條目頁   最上面印那一組的 note；條目照 at 裡第一個四位數年份由舊到新，同年照資料順序，
 *            沒有年份的排最後；排序只在畫的時候做，每一組都畫過之後 REFS 每組、每條的順序不變
 *   高度     兩層選單在 22、24、30 列都 ≤ 列數 − 1（paint() 只留 termRows() - 1 行，多的從上面砍）
 *   寬度     screenW 44：第一層每一行 ≤ 44 欄，大類的說明整句畫得出來
 *
 * 這一檔按鍵驅動真的 refsScreen()，不能 enableAuto()：AUTO 下 select()
 * 自己選、out() 是空操作。setNoPause(true) 讓條目頁一次畫完所有頁就回到選單，所以按一個
 * 數字鍵收到的行是「游標移過去的選單 → 條目頁 → 回來的選單」，lastMenu() 與 pagesOf()
 * 照這個形狀切。
 */

const U = await import('../../src/core/util.mjs');
const { C, ESC, displayWidth, strip } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');                    // 人物頁是 registry.mjs splice 進 REFS 的
const { REFS, SHELVES, refsScreen } = await import('../../src/refs.mjs');
const { REF_PEOPLE } = await import('../../src/legends/real-people.mjs');

T.setNoPause(true);

/*
 * paged() 每畫一頁先 clear()，那串清畫面的控制碼直接寫進 stdout，測試執行器會原封不動
 * 印出來、清掉跑測試的人的終端。這一檔只拿掉那一串，其餘照常寫出去。
 */
const CLEAR = ESC + '[2J' + ESC + '[3J' + ESC + '[H';
const write = process.stdout.write;
process.stdout.write = function (chunk, ...rest) { return chunk === CLEAR || write.call(this, chunk, ...rest); };
after(() => { process.stdout.write = write; });

const ORIGIN = '起點';
const BACK = '返回';
const RULE = '── 研究考據';                     // 兩層選單共用的標題列，去色碼後的開頭
const HINT = /^\s+↑\/↓ 移動/;                  // 選單的最後一行
const ROW = /^\s+(?:❯\s+)?(\d+)\. (.*)$/;      // 選項那一列：編號，然後是標籤與灰字
const ENTRY = '  ' + C.bold + C.Wht;           // 條目頁裡每一條的標題列開頭（帶色碼）
const OSC = ESC + ']8;;';                      // 標題列的超連結：OSC 8 ＋ 網址 ＋ BEL
const BEL = String.fromCharCode(7);
const tick = () => new Promise((done) => setTimeout(done, 1));
const shelfNames = () => SHELVES.map((sh) => sh.name);
const yearOf = (it) => { const hit = /\d{4}/.exec(it.at || ''); return hit ? Number(hit[0]) : null; };
const orderOf = () => REFS.map((grp) => [grp.g, grp.items.map((it) => it.t)]);
const ORDER = orderOf();                       // 這一檔畫任何東西之前，REFS 每組、每條的順序

/** 收到的行裡最後一張選單：最後一條研究考據標題列的前一行到結尾。 */
function lastMenu(lines) {
  const at = lines.map(strip).findLastIndex((line) => line.startsWith(RULE));
  return at < 0 ? [] : lines.slice(Math.max(0, at - 1));
}

/** 一張選單：標題、標題底下那一行、每一項的標籤、游標在第幾項、游標底下那一行、整張的行。 */
function readMenu(frame) {
  const plain = frame.map(strip);
  let at = plain.findIndex((line) => line.startsWith(RULE)) + 1;
  while (at < plain.length && !plain[at].trim()) at++;
  const menu = { title: (plain[at] || '').trim(), desc: (plain[at + 1] || '').trim(),
    labels: [], cursor: 0, tag: '', lines: frame };
  plain.forEach((line, i) => {
    const hit = ROW.exec(line);
    if (!hit) return;
    menu.labels.push(hit[2].replace(/\s*\d+ [篇類]$/, '').trim());
    if (line.includes('❯')) { menu.cursor = Number(hit[1]); menu.tag = (plain[i + 1] || '').trim(); }
  });
  return menu;
}

/** 收到的行裡每一張選單的標題，照畫出來的順序。 */
function menuTitles(lines) {
  return lines.map(strip).flatMap((line, i) => (line.startsWith(RULE) ? [readMenu(lines.slice(i)).title] : []));
}

/** 按數字鍵進一組之後收到的行裡，條目頁那一段：第一張選單的提示行之後、回來的選單之前。 */
function pagesOf(lines) {
  const plain = lines.map(strip);
  const from = plain.findIndex((line) => HINT.test(line)) + 1;
  const to = plain.findLastIndex((line) => line.startsWith(RULE)) - 1;
  return lines.slice(from, Math.max(from, to));
}

/** 條目頁的組名（titleRule 那一行）與它底下第一行字。 */
function pageHead(pages) {
  const plain = pages.map(strip);
  const at = plain.findIndex((line) => line.startsWith('── '));
  let next = at + 1;
  while (next < plain.length && !plain[next].trim()) next++;
  return { name: at < 0 ? '' : plain[at].replace(/^── /, '').replace(/ ─*$/, ''),
    note: (plain[next] || '').trim() };
}

/** 條目頁畫出來的每一條，照畫的順序對回 grp.items 的索引（用標題列帶的網址比對）；讀不出來的是 -1。 */
function drawnOrder(pages, grp) {
  const used = new Set();
  return pages.filter((line) => line.startsWith(ENTRY)).map((line) => {
    const from = line.indexOf(OSC);
    const url = from < 0 ? '' : line.slice(from + OSC.length, line.indexOf(BEL, from));
    const at = grp.items.findIndex((it, j) => it.url === url && !used.has(j));
    used.add(at);
    return at;
  });
}

/**
 * 開一個 refsScreen()，回傳驅動它的把手。got 是最近一次按鍵收到的行（帶色碼），
 * menu() 讀其中最後一張選單。
 */
function open(cols = 100, rows = 30) {
  fixTerm(cols, rows);
  U.syncW();
  const run = { done: false };
  T.capBegin();
  run.settled = refsScreen().then(() => { run.done = true; });
  run.got = T.capEnd(null);
  run.key = async (str, name) => {
    T.capBegin();
    process.stdin.emit('keypress', str, { name });
    await tick();
    run.got = T.capEnd(null);
    return run.got;
  };
  run.digit = (num) => run.key(String(num), String(num));
  run.esc = () => run.key(undefined, 'escape');
  run.menu = () => readMenu(lastMenu(run.got));
  return run;
}

/** 一路 Esc 退到 refsScreen() 結束。 */
async function close(run) {
  for (let i = 0; i < 3 && !run.done; i++) await run.esc();
  assert.ok(run.done, 'Esc 三次還沒退出考據頁');
}

/**
 * 每一組都按數字鍵走進去一次：人物頁與起點從第一層，其餘從它那個大類的第二層。
 * 回傳 [{ label（選單上那一項）, pages（條目頁的行）}]。
 */
async function visitAll() {
  const run = open();
  const visits = [];
  for (const [i, label] of run.menu().labels.entries()) {
    if (label === BACK) continue;
    if (!shelfNames().includes(label)) {
      visits.push({ label, pages: pagesOf(await run.digit(i + 1)) });
      continue;
    }
    await run.digit(i + 1);
    for (const [j, inner] of run.menu().labels.entries()) {
      if (inner !== BACK) visits.push({ label: inner, pages: pagesOf(await run.digit(j + 1)) });
    }
    await run.esc();
  }
  await close(run);
  return visits;
}

afterEach(() => {
  process.stdin.removeAllListeners('keypress');
  fixTerm(100, 30);
  U.syncW();
});

describe('分組', () => {
  test('每一組的 s 都是 SHELVES 裡的大類，每個大類至少一組；沒有 s 的只有人物頁與起點', () => {
    const names = shelfNames();
    assert.equal(new Set(names).size, names.length, '大類重名：' + names.join('、'));
    const stray = REFS.filter((grp) => grp.s && !names.includes(grp.s)).map((grp) => `${grp.g}（${grp.s}）`);
    assert.deepEqual(stray, [], 's 不是 SHELVES 裡的大類：' + stray.join('、'));
    const empty = names.filter((name) => !REFS.some((grp) => grp.s === name));
    assert.deepEqual(empty, [], '這幾個大類底下一組都沒有：' + empty.join('、'));
    const loose = REFS.filter((grp) => !grp.s).map((grp) => grp.g);
    assert.deepEqual([...loose].sort(), [REF_PEOPLE.g, ORIGIN].sort(), '沒有 s 的組：' + loose.join('、'));
  });

  test('第一層是人物頁、起點、每個大類、返回；每一組恰好在一個大類的第二層，第二層 ≤ 9 項、最後一項是返回', async () => {
    const run = open();
    assert.deepEqual(run.menu().labels, [REF_PEOPLE.g, ORIGIN, ...shelfNames(), BACK], '第一層的順序');
    const homes = new Map(REFS.map((grp) => [grp.g, []]));
    for (const [i, sh] of SHELVES.entries()) {
      await run.digit(i + 3);
      const inner = run.menu();
      assert.equal(inner.title, sh.name, `第一層按 ${i + 3} 應該進「${sh.name}」`);
      assert.ok(inner.labels.length <= 9, `「${sh.name}」的第二層有 ${inner.labels.length} 項，數字直選只到 9`);
      assert.equal(inner.labels.at(-1), BACK, `「${sh.name}」的第二層最後一項不是返回`);
      const groups = inner.labels.slice(0, -1);
      assert.deepEqual([...groups].sort(), REFS.filter((grp) => grp.s === sh.name).map((grp) => grp.g).sort(),
        `「${sh.name}」的第二層跟 s 是「${sh.name}」的組對不上`);
      for (const label of groups) (homes.get(label) || []).push(sh.name);
      await run.esc();
    }
    const wrong = [...homes]
      .filter(([name, shelves]) => shelves.length !== ([REF_PEOPLE.g, ORIGIN].includes(name) ? 0 : 1))
      .map(([name, shelves]) => `${name}：${shelves.join('、') || '一個都沒有'}`);
    assert.deepEqual(wrong, [], '這幾組不是恰好在一個大類底下（人物頁與起點是零個）：\n  ' + wrong.join('\n  '));
    await close(run);
  });
});

describe('說明', () => {
  test('每個大類與每一組都有說明、每一條都有 t 與 d；說明畫在第一層選中的大類底下、第二層與條目頁的最上面', async () => {
    const blank = (text) => typeof text !== 'string' || !text.trim();
    const missing = [
      ...SHELVES.filter((sh) => blank(sh.note)).map((sh) => `大類「${sh.name}」沒有說明`),
      ...REFS.filter((grp) => blank(grp.note)).map((grp) => `「${grp.g}」沒有 note`),
      ...REFS.flatMap((grp) => grp.items.filter((it) => blank(it.t) || blank(it.d))
        .map((it) => `「${grp.g}」有一條沒有 t 或 d：${it.t || it.url}`)),
    ];
    assert.deepEqual(missing, [], missing.join('\n  '));

    const run = open();
    await run.key(undefined, 'down');
    for (const [i, sh] of SHELVES.entries()) {
      await run.key(undefined, 'down');
      const top = run.menu();
      assert.equal(top.cursor, i + 3, `↓ 應該停在第 ${i + 3} 項`);
      assert.equal(top.tag, sh.note, `第一層游標停在「${sh.name}」時底下那一行`);
    }
    for (const [i, sh] of SHELVES.entries()) {
      await run.digit(i + 3);
      assert.equal(run.menu().desc, sh.note, `「${sh.name}」的第二層最上面那一行`);
      await run.esc();
    }
    await close(run);

    for (const { label, pages } of await visitAll()) {
      const grp = REFS.find((one) => one.g === label);
      assert.deepEqual(pageHead(pages), { name: label, note: grp.note.trim() }, `「${label}」的條目頁最上面`);
    }
  });
});

describe('高度', () => {
  test('22、24、30 列：第一層與每一個大類的第二層都 ≤ 列數 − 1', async () => {
    const over = [];
    for (const cols of [46, 100]) {
      for (const rows of [22, 24, 30]) {
        const run = open(cols, rows);
        const measure = (what) => {
          const { lines } = run.menu();
          assert.ok(lines.length > 0, `${cols} 欄 ${rows} 列：${what}沒有畫出來`);
          if (lines.length > rows - 1) {
            over.push(`${cols} 欄 ${rows} 列 ${what}：${lines.length} 行，paint() 只留 ${rows - 1} 行`);
          }
        };
        measure('第一層');
        for (const [i, sh] of SHELVES.entries()) {
          await run.digit(i + 3);
          measure(`「${sh.name}」的第二層`);
          await run.esc();
        }
        await close(run);
      }
    }
    assert.deepEqual(over, [], over.join('\n  '));
  });
});

describe('退一層與游標', () => {
  test('返回、q、Esc 都退一層：第二層回第一層、游標停在剛才那個大類；第一層退出考據頁', async () => {
    const run = open();
    const topTitle = run.menu().title;
    const where = () => [run.menu().title, run.menu().cursor];
    await run.digit(4);
    assert.deepEqual(where(), [SHELVES[1].name, 1], '第一層按 4 應該進第二個大類、游標在第 1 項');
    await run.esc();
    assert.deepEqual(where(), [topTitle, 4], 'Esc 應該回第一層、游標在第 4 項');
    await run.digit(5);
    await run.key('q', 'q');
    assert.deepEqual(where(), [topTitle, 5], 'q 應該回第一層、游標在第 5 項');
    await run.digit(3);
    await run.digit(run.menu().labels.length);
    assert.deepEqual(where(), [topTitle, 3], '第二層的返回應該回第一層、游標在第 3 項');
    await run.digit(run.menu().labels.length);
    assert.equal(run.done, true, '第一層的返回應該退出考據頁');

    for (const [str, name] of [[undefined, 'escape'], ['q', 'q']]) {
      const again = open();
      await again.key(str, name);
      assert.equal(again.done, true, `第一層按 ${name} 應該退出考據頁`);
    }
  });

  test('第二層按 1 進那個大類的第一類，看完回第二層、游標在第 1 項；按 2 回來停在第 2 項', async () => {
    const run = open();
    await run.digit(4);
    const inner = run.menu();
    for (const num of [1, 2]) {
      const got = await run.digit(num);
      assert.equal(pageHead(pagesOf(got)).name, inner.labels[num - 1], `第二層按 ${num} 進的條目頁`);
      assert.deepEqual([run.menu().title, run.menu().cursor], [inner.title, num],
        `看完「${inner.labels[num - 1]}」應該回「${inner.title}」、游標在第 ${num} 項`);
    }
    await close(run);
  });

  test('第一層按 2 直接進起點的條目頁、不經過第二層，回來游標在第 2 項；按 1 的人物頁也一樣', async () => {
    const run = open();
    const topTitle = run.menu().title;
    for (const [num, name] of [[2, ORIGIN], [1, REF_PEOPLE.g]]) {
      const got = await run.digit(num);
      assert.equal(pageHead(pagesOf(got)).name, name, `第一層按 ${num} 進的條目頁`);
      assert.deepEqual(menuTitles(got), [topTitle, topTitle], `第一層按 ${num} 到回來之間出現了別的選單`);
      assert.equal(run.menu().cursor, num, `看完「${name}」回來游標應該在第 ${num} 項`);
    }
    await close(run);
  });
});

describe('條目頁的順序', () => {
  test('每一類照 at 裡第一個四位數年份由舊到新畫，同年照資料順序，沒有年份的排最後', async () => {
    const visits = await visitAll();
    assert.deepEqual(visits.map((one) => one.label).sort(), REFS.map((grp) => grp.g).sort(), '有組沒走到');
    const bad = [];
    for (const { label, pages } of visits) {
      const grp = REFS.find((one) => one.g === label);
      const order = drawnOrder(pages, grp);
      if ([...order].sort((one, other) => one - other).join() !== [...grp.items.keys()].join()) {
        bad.push(`「${label}」畫出來的條目跟資料對不上：${order.join(',')}`);
        continue;
      }
      for (let i = 1; i < order.length; i++) {
        const [prev, next] = [grp.items[order[i - 1]], grp.items[order[i]]];
        const [was, now] = [yearOf(prev), yearOf(next)];
        if (was === null && now !== null) bad.push(`「${label}」沒有年份的「${prev.t}」排在 ${now} 年的「${next.t}」前面`);
        else if (was !== null && now !== null && now < was) bad.push(`「${label}」${was} 年的「${prev.t}」排在 ${now} 年的「${next.t}」前面`);
        else if (was === now && order[i] < order[i - 1]) bad.push(`「${label}」同年或都沒有年份的「${prev.t}」與「${next.t}」沒照資料順序`);
      }
    }
    assert.deepEqual(bad, [], bad.slice(0, 8).join('\n  '));
  });

  test('每一組都畫過之後，REFS 每組、每條的順序跟這一檔畫任何東西之前一樣', async () => {
    await visitAll();
    const now = orderOf();
    assert.deepEqual(now.map(([name]) => name), ORDER.map(([name]) => name), 'REFS 的組順序變了');
    const moved = ORDER.filter(([, titles], i) => now[i][1].join('\n') !== titles.join('\n')).map(([name]) => name);
    assert.deepEqual(moved, [], '畫過之後條目順序變了的組：' + moved.join('、'));
  });
});

describe('寬度', () => {
  test('screenW 44：第一層每一行（含標題列）≤ 44 欄，游標停在每個大類上時說明整句畫得出來', async () => {
    const run = open(46, 30);
    assert.equal(U.screenW, 44, 'fixTerm(46) 之後 screenW 應該是 44');
    const plain = run.menu().lines.map(strip);
    const title = plain.find((line) => line.startsWith(RULE)) || '';
    assert.ok(title && displayWidth(title) <= 44, `標題列 ${displayWidth(title)} 欄：${title}`);
    const wide = plain.filter((line) => displayWidth(line) > 44);
    assert.deepEqual(wide, [], '44 欄時超寬的行：\n  ' + wide.join('\n  '));
    await run.key(undefined, 'down');
    for (const sh of SHELVES) {
      await run.key(undefined, 'down');
      assert.equal(run.menu().tag, sh.note, `44 欄時「${sh.name}」的說明沒有整句畫出來`);
    }
    await close(run);
  });
});

