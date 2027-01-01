import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm } from '../helpers.mjs';

/*
 * 窄版選單上游標停著的那一項：互動的 select 什麼時候開始滾、換一項或離開的時候怎麼停，相容模式下送到終端的是什麼字。
 * 游標一動、從內文回來、終端寬度變了，都算重新停上去，從頭計時。選定、離開、按 ← 回內文、Ctrl+C 之後選單不能再自己重畫：
 * 晚到的那一次重畫會把選單畫到下一頁上；真的計時器 unref，行程不會因為它不結束。
 * --audit／--preview 要的是固定的畫面；正在收畫面時收的是要交給分頁的一整頁：這兩種、加上輸入輸出不是終端，都不滾，
 * 畫的跟沒滾的一樣。ASCII 相容模式照樣滾，開著它用窄終端玩的人一樣要讀得完：換符號是輸出那一刻整串換的，
 * 先切再換的話，整個詞一起換的 Χρησμός 被切成半截就換不成 ASCII，換完多出來的一欄又讓那一列變寬，
 * 所以游標那一項先換再量、再切；沒開相容模式時一個字都不換。
 * 規則寫在 MAINTENANCE『版面規則』。這一支檢查 select 什麼時候重畫、什麼時候停、相容模式下送出去的字；
 * 一幀畫什麼在 test/unit/menu-scroll-frame.test.mjs。
 * 時刻都從畫面量：推自己的時鐘，看收到的幀變了沒有（畫出來一樣的重畫不算動）。
 *
 *   MS1a        一停上去，名字放不下的那一列是完整的名字接提示
 *   MS1b        停住 0.95 秒才第一次動
 *   MS2a        游標那一列先滾完、跳回開頭，說明才滾
 *   MS2b        游標一動，新的那一項從頭算
 *   MS2c        放得下的不滾
 *   MS3a～MS3c  選定、離開、按 ← 回內文、Ctrl+C 之後選單不再自己重畫
 *   MS3d        從內文回來從頭算
 *   MS4a、MS4b  --audit／--preview、不是終端、正在收畫面時不滾
 *   MS5         終端寬度中途變了從頭算
 *   MS6         真的計時器還掛著，行程照樣結束
 *   MS7a        相容模式下也滾
 *   MS7b        相容模式下 Χρησμός 被切到也是換好的字，那一列寬度不變
 *   MS7c        相容模式下滾到尾巴，看得到最後一個字
 *   MS7d        沒開相容模式時，滾出來的每一幀照原來的字畫
 *
 * 前提：不能 enableAuto()——無人值守的 select 不讀鍵也不畫，那一條是 menu-scroll-frame.test.mjs#SF4。
 * 暫停要開著（setNoPause(false)）；滾動的時鐘換成這裡自己推的那一支（setScrollClock），換上之後 stdin 不是終端也照樣掛。
 * MS4b、MS6 與 MS7a 的後半量的是真的時鐘，換的是全域的 setTimeout；輸入輸出是不是終端由這幾條自己標（withStdio），
 * 不靠測試框架的子行程輸出剛好不是終端——直接 node 這一支檔、在真的終端跑也一樣。
 * MS7b、MS7c 量的是送到終端的字（換 process.stdout.write、不在收畫面）：相容模式換符號在輸出那一刻才做，收畫面收到的是還沒換的。
 * 換掉 process.stdout.write 的那幾段（MS3c、MS4b、MS6、MS7a、MS7b、MS7c）不能 await：換著的時候測試框架自己的輸出也不會印出來，
 * 少一條結果、不報錯。
 */

const U = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { displayWidth, strip } = U;
const DELAY = T.SCROLL_DELAY_MS;
const STEP = T.SCROLL_STEP_MS;
const HOLD = T.SCROLL_HOLD_MS;
/* 第一次動的時刻：停住 DELAY 之後再一格 */
const FIRST = DELAY + STEP;
const CR = String.fromCharCode(13);
const tick = () => new Promise((done) => setTimeout(done, 1));

fixTerm(46, 24);
U.syncW();
T.setNoPause(false);

/* 自己推的時鐘：advance(ms) 依序跑到期的計時器，queue 是還掛著的，armed 是一共掛過幾個 */
function fakeClock() {
  const clock = { now: 0, queue: [], seq: 0, armed: 0 };
  clock.api = {
    now: () => clock.now,
    setTimeout: (fn, ms) => {
      clock.seq++;
      clock.armed++;
      clock.queue.push({ id: clock.seq, due: clock.now + ms, fn });
      return clock.seq;
    },
    clearTimeout: (id) => { clock.queue = clock.queue.filter((job) => job.id !== id); },
  };
  clock.advance = (ms) => {
    const end = clock.now + ms;
    for (;;) {
      clock.queue.sort((a, b) => a.due - b.due);
      const job = clock.queue[0];
      if (!job || job.due > end) break;
      clock.queue.shift();
      clock.now = job.due;
      job.fn();
    }
    clock.now = end;
  };
  return clock;
}
/* 還掛著的計時器各在幾毫秒後到期；寫成一句 */
const dues = (clock) => clock.queue.map((job) => job.due - clock.now);
const pending = (clock) => (clock.queue.length
  ? '掛著 ' + clock.queue.length + ' 個計時器：' + dues(clock).map((ms) => (ms === Infinity ? '永遠不到期' : ms + ' 毫秒後到期')).join('、')
  : '沒有掛計時器');

const ITEMS = () => [
  { label: '推出產品、規模變現', hint: '資金 +++ · 安全債 + · 風險曝光升高',
    tag: '現在的客戶，每一家都有一份合約、一個窗口、一個你們叫得出的名字。', value: 'a' },
  { label: '擴建', hint: '短', tag: '短', value: 'b' },
];
/* 兩項都放不下：游標從一項換到另一項 */
const TWO_LONG = () => [ITEMS()[0], { label: '募集新一輪資金', hint: '估值上升、股權稀釋、董事會的信心下滑', value: 'c' }];
const OPTS = { header: () => ['頁頭'], title: '你要怎麼做？', allowQuit: true };

/* 開一個 select()，回傳驅動它的把手；first 是第一次畫的那一幀 */
function drive(clock, extra = {}) {
  const items = extra.items || ITEMS();
  const opts = { ...OPTS, ...extra, items };
  const run = { done: false, value: undefined, items, opts };
  T.capBegin();
  run.settled = T.select(opts).then((v) => { run.done = true; run.value = v; });
  run.first = T.capEnd(null);
  run.at = (ms) => { T.capBegin(); clock.advance(ms - clock.now); return T.capEnd(null); };
  run.key = async (str, name, more = {}) => {
    T.capBegin();
    process.stdin.emit('keypress', str, { name, ...more });
    await tick();
    return T.capEnd(null);
  };
  return run;
}
/* 一停上去那一幀：照 scrollAt 第 0 毫秒畫 */
const settled = (run, idx) => T.menuLines(run.opts, run.items, idx, T.scrollAt(T.scrollPlan(run.opts, run.items, idx), 0));
const cursorRow = (frame) => strip(frame.find((line) => strip(line).includes('❯')) || '');
const descRow = (frame) => strip(frame[frame.findIndex((line) => strip(line).includes('❯')) + 1] || '');
/* 一行跟該有的樣子差在哪：看得見的字不同印看得見的字，只差色碼印原始字串 */
function differ(got, want) {
  const plain = strip(got ?? '').trimEnd() !== strip(want ?? '').trimEnd();
  const show = (line) => (plain ? strip(line ?? '').trimEnd() : JSON.stringify(line));
  return '「' + show(got) + '」，該是「' + show(want) + '」';
}
/* 兩幀第一個不一樣的地方寫成一句；一樣回空字串 */
function frameDiff(got, want) {
  if (got.length !== want.length) return got.length + ' 行，該是 ' + want.length + ' 行';
  const n = got.findIndex((line, row) => line !== want[row]);
  return n < 0 ? '' : '第 ' + (n + 1) + ' 行是' + differ(got[n], want[n]);
}
/* 收到的行切成一幀一幀：每一幀的行數是 size */
function framesOf(lines, size) {
  const frames = [];
  for (let at = 0; at < lines.length; at += size) frames.push(lines.slice(at, at + size));
  return frames;
}
/*
 * what 那一刻起，畫面要從頭等：推到 FIRST − 1 毫秒，畫出來的每一幀都跟 base（一停上去那一幀）一樣；
 * 再推 1 毫秒，最後一幀動了。畫出來一樣的重畫不算動。
 */
function assertStart(run, clock, base, what) {
  const start = clock.now;
  const early = framesOf(run.at(start + FIRST - 1), base.length).filter((frame) => frameDiff(frame, base) !== '').length;
  assert.equal(early, 0, what + '之後 ' + (FIRST - 1) + ' 毫秒以內畫面就動了 ' + early + ' 次，該等到 ' + FIRST + ' 毫秒才動');
  const last = framesOf(run.at(start + FIRST), base.length).pop();
  assert.ok(last && frameDiff(last, base) !== '', what + '之後 ' + FIRST + ' 毫秒那一刻畫面沒有動');
}
/* 推 20 秒（比一整圈長），數選單自己重畫了幾次 */
const redrawsIn20s = (run, clock) => framesOf(run.at(clock.now + 20000), run.first.length).length;
/* 同步那一段把 stdin、stdout 的 isTTY 標成 tty、stdout.write 換成 sink，做完換回來 */
function withStdio(tty, sink, fn) {
  const was = [process.stdin.isTTY, process.stdout.isTTY];
  const { write } = process.stdout;
  process.stdin.isTTY = tty;
  process.stdout.isTTY = tty;
  process.stdout.write = sink;
  try { fn(); } finally {
    process.stdout.write = write;
    [process.stdin.isTTY, process.stdout.isTTY] = was;
  }
}
/* 標成終端、寫出去的丟掉 */
const asTerminal = (fn) => withStdio(true, () => true, fn);
/* 拿掉跟前一幀一模一樣的重畫（畫出來一樣的不算動） */
const changed = (frames) => frames.filter((frame, n) => n === 0 || frameDiff(frame, frames[n - 1]) !== '');
/* 一串不對的地方寫成一句：列前五處，多的印共幾處 */
const listed = (bad) => bad.slice(0, 5).join('；') + (bad.length > 5 ? '；……共 ' + bad.length + ' 處' : '');

/* 送到終端的一幀切成一行一行看得見的字：拿掉游標歸位、清行、色碼這些控制序列 */
const CONTROL = /\x1b\[[0-9;]*[A-Za-z]/g;
const screenOf = (chunk) => chunk.replace(CONTROL, '').split('\n').slice(0, -1);
/* 一段字在相容模式下送到終端是什麼樣子：真的走一次輸出（stdout.write 換掉、同步做完） */
function asciiOf(text) {
  const sent = [];
  const was = T.SAFE;
  T.setSafe(true);
  try {
    withStdio(true, (chunk) => { sent.push(String(chunk)); return true; }, () => { T.out(text); T.flush(); });
  } finally {
    T.setSafe(was);
  }
  return screenOf(sent.join(''))[0];
}
/*
 * Χρησμός：term.mjs 的 SAFE_PAIRS 裡整個詞一起換的那一對，換完多一欄。
 * 名字、提示、說明（一行的與兩行的第二行）、灰項理由各放一次，位置排成滾的時候會被左邊或右邊切到。
 */
const WORD = 'Χρησμός';
/* 希臘字母（U+0370～U+03FF）：送到終端的字裡有它，就是那個詞被切成半截、沒換成 ASCII */
const GREEK = new RegExp('[' + String.fromCodePoint(0x370) + '-' + String.fromCodePoint(0x3ff) + ']');
const WORD_ITEM = () => ({ label: '回應 ' + WORD + ' 的點名', hint: '資金 + · 公眾信任 + · 下一期 ' + WORD + ' 還會再寫一次',
  tag: '每一家客戶都讀過 ' + WORD + ' 寫的那一篇，問的都是同一件事：你們要怎麼回應。', value: 'w' });
const WORD_GRAY = () => ({ label: '募集新一輪資金', disabled: true, reason: '董事會要先看 ' + WORD + ' 下一期怎麼寫', tag: '灰項的說明' });
/* 說明是兩行的那一種（事件的選項）：第一行放得下，第二行放不下、要滾 */
const WORD_LINES = () => ({ label: '寫一份聲明', hint: '短',
  tag: ['短', '第二行說明也放不下：' + WORD + ' 寫的那一篇，每一家客戶都讀過。'], value: 'l' });
/* 相容模式下游標那一列的開頭：游標符號換過之後的樣子，從輸出量，不寫死 */
const CURSOR_LEAD = '  ' + asciiOf('❯') + ' ';
/*
 * 相容模式下要量的四格：哪一張選單、按哪幾個鍵停到那一項、量游標那一列（row 0）還是底下說明的第幾行（row 1、2）、
 * 那一格的字是哪一個欄位。游標那一列前面八欄是游標符號與編號，說明那一行前面七格空白，之後才是滾的那一段（lead）。
 */
const WORD_CELLS = [
  { what: '可選項的名字與提示', items: () => [WORD_ITEM(), ITEMS()[1]], keys: [], row: 0, lead: 8, text: (items) => items[0].hint },
  { what: '可選項的說明', items: () => [WORD_ITEM(), ITEMS()[1]], keys: [], row: 1, lead: 7, text: (items) => items[0].tag },
  { what: '灰項的名字與理由', items: () => [ITEMS()[1], WORD_GRAY()], keys: ['down'], row: 0, lead: 8, text: (items) => items[1].reason },
  { what: '兩行說明的第二行', items: () => [WORD_LINES(), ITEMS()[1]], keys: [], row: 2, lead: 7, text: (items) => items[0].tag[1] },
];
/* 這幾格滾完一整圈的上限：停住之後最多兩段在輪（游標那一列、說明），每一段要滾的都不到 80 欄 */
const ROUND = DELAY + 2 * (80 * STEP + HOLD);
/*
 * 相容模式下開 select：按 keys 停到要量的那一項，推 ROUND 毫秒，按 q 離開。回傳停上去之後送到終端的每一幀裡
 * 那一格的整列（line）與滾的那一段（body）。換著 stdout.write 的這一段全是同步的（見檔頭）。
 */
function asciiCell(cell) {
  const clock = fakeClock();
  const items = cell.items();
  const sent = [];
  let from = 0;
  T.setScrollClock(clock.api);
  T.setSafe(true);
  withStdio(true, (chunk) => { sent.push(String(chunk)); return true; }, () => {
    T.select({ ...OPTS, items });
    for (const name of cell.keys) process.stdin.emit('keypress', undefined, { name });
    from = sent.length - 1;
    clock.advance(ROUND);
    process.stdin.emit('keypress', 'q', { name: 'q' });
  });
  return sent.slice(from).map((chunk) => {
    const lines = screenOf(chunk);
    const cursor = lines.findIndex((line) => line.startsWith(CURSOR_LEAD));
    const line = cursor < 0 ? '' : lines[cursor + cell.row] ?? '';
    return { line, body: line.slice(cell.lead) };
  });
}
/* 那一段只露出 word 的一部分：開頭是它的後半、或結尾是它的前半（被左邊或右邊切到） */
const cutWord = (body, word) => Array.from({ length: word.length - 1 }, (_, k) => k + 1)
  .some((k) => body.startsWith(word.slice(k)) || body.endsWith(word.slice(0, k)));
/* 一格的每一幀裡滾得最遠的那一段：開始變了之後、變回第一幀之前的最後一幀 */
function farthest(frames) {
  const bodies = frames.map((frame) => frame.body);
  const back = bodies.findIndex((body, n) => n > 0 && body === bodies[0] && bodies[n - 1] !== bodies[0]);
  return bodies[(back < 0 ? bodies.length : back) - 1];
}

afterEach(() => { process.stdin.removeAllListeners('keypress'); T.setScrollClock(null); T.setSafe(false); T.setNoPause(false); });

describe('MS1 一停上去與開始的時刻', () => {
  test('MS1a 一停上去，名字放不下的那一列是完整的名字接提示，其餘照舊', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    const first = frameDiff(run.first, settled(run, 0));
    assert.equal(first, '', 'select 畫的第一幀不是 scrollAt 0 毫秒那一幀：' + first);
    const row = cursorRow(run.first);
    assert.ok(row.includes('推出產品、規模變現  資金'),
      '一停上去游標那一列是「' + row.trim() + '」，該是完整的名字「推出產品、規模變現」空兩格接提示');
    const still = T.menuLines(run.opts, run.items, 0);
    const others = [];
    run.first.forEach((line, n) => {
      if (!strip(line).includes('❯') && line !== still[n]) others.push('第 ' + (n + 1) + ' 行是' + differ(line, still[n]));
    });
    assert.deepEqual(others, [], '一停上去，游標那一列以外的列跟沒滾的樣子不同：' + others.join('；'));
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS1b 停住 0.95 秒才第一次動，之前畫面不動', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    assertStart(run, clock, run.first, '停住');
    await run.key(CR, 'return');
    await run.settled;
  });
});

describe('MS2 先後與游標一動', () => {
  test('MS2a 游標那一列先滾完、跳回開頭，說明才滾', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    const plan = T.scrollPlan(run.opts, run.items, 0);
    const whiteEnd = DELAY + plan.white * STEP + HOLD;
    const cycle = whiteEnd + plan.tags[0] * STEP + HOLD;
    const desc0 = descRow(run.first);
    const row0 = cursorRow(run.first);
    let whiteMoves = 0;
    let descMoves = 0;
    for (let ms = FIRST; ms < cycle; ms += 50) {
      const frame = run.at(ms);
      if (!frame.length) continue;
      const lines = frame.slice(-run.first.length);
      const descMoved = descRow(lines) !== desc0;
      if (ms < whiteEnd + STEP) {
        assert.ok(!descMoved, ms + ' 毫秒說明就動了，該等游標那一列滾完、在 ' + whiteEnd + ' 毫秒跳回開頭，' +
          (whiteEnd + STEP) + ' 毫秒才動');
      } else {
        assert.equal(cursorRow(lines), row0,
          ms + ' 毫秒說明在滾，游標那一列是「' + cursorRow(lines).trim() + '」，該停在開頭「' + row0.trim() + '」');
      }
      if (ms < whiteEnd) whiteMoves++;
      if (descMoved) descMoves++;
    }
    assert.equal(whiteMoves, plan.white,
      '游標那一列要滾 ' + plan.white + ' 欄，該一格重畫一次共 ' + plan.white + ' 次，實際 ' + whiteMoves + ' 次');
    assert.equal(descMoves, plan.tags[0],
      '說明要滾 ' + plan.tags[0] + ' 欄，該一格重畫一次共 ' + plan.tags[0] + ' 次，實際 ' + descMoves + ' 次');
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS2b 游標一動，新的那一項從頭算', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock, { items: TWO_LONG() });
    run.at(DELAY + 5 * STEP);
    const base = settled(run, 1);
    const down = frameDiff(await run.key(undefined, 'down'), base);
    assert.equal(down, '', '滾到一半按 ↓，第二項那一幀不是它一停上去的樣子：' + down);
    assertStart(run, clock, base, '按 ↓ 換到第二項');
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS2c 放得下的不滾：游標移到全部放得下的那一項，照沒滾的樣子、不掛計時器', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    run.at(DELAY + 5 * STEP);
    const down = frameDiff(await run.key(undefined, 'down'), T.menuLines(run.opts, run.items, 1));
    assert.equal(down, '', '滾到一半按 ↓ 到放得下的第二項，那一幀跟沒滾的樣子不同：' + down);
    assert.equal(clock.queue.length, 0, '游標停在放得下的第二項上，' + pending(clock) + '，該一個都沒有');
    await run.key(CR, 'return');
    await run.settled;
  });
});

describe('MS3 離開選單與回內文', () => {
  test('MS3a 選定或按 q 離開之後，選單不再自己重畫', async () => {
    for (const [str, name, what] of [[CR, 'return', '按 Enter 選定'], ['q', 'q', '按 q 離開']]) {
      const clock = fakeClock();
      T.setScrollClock(clock.api);
      const run = drive(clock);
      assert.ok(run.at(DELAY + 3 * STEP).length > 0, what + '之前，推到 ' + (DELAY + 3 * STEP) + ' 毫秒選單沒有在滾');
      await run.key(str, name);
      await run.settled;
      const after = redrawsIn20s(run, clock);
      assert.equal(after, 0, what + '之後推了 20 秒，選單又自己重畫了 ' + after + ' 次（會畫到下一頁上）');
    }
  });
  test('MS3b 按 ← 回內文的時候，選單不再自己重畫', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    let during = -1;
    const run = drive(clock, {
      back: async () => {
        const prev = T.capBegin();
        clock.advance(20000);
        during = framesOf(T.capEnd(prev), run.first.length).length;
      },
    });
    assert.ok(run.at(DELAY + 3 * STEP).length > 0, '按 ← 之前，推到 ' + (DELAY + 3 * STEP) + ' 毫秒選單沒有在滾');
    await run.key(undefined, 'left');
    assert.equal(during, 0, during < 0 ? '按 ← 沒有叫到 back（沒去內文頁）'
      : '停在內文頁上推了 20 秒，選單自己重畫了 ' + during + ' 次（畫到內文頁上）');
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS3d 從內文回來，從頭算', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock, { back: async () => {} });
    run.at(DELAY + 3 * STEP);
    const base = settled(run, 0);
    const back = frameDiff(await run.key(undefined, 'left'), base);
    assert.equal(back, '', '從內文回來那一幀不是一停上去的樣子：' + back);
    assertStart(run, clock, base, '從內文回來');
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS3c 按 Ctrl+C 結束之後，選單不再自己重畫', () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    assert.ok(run.at(DELAY + 3 * STEP).length > 0, '按 Ctrl+C 之前，推到 ' + (DELAY + 3 * STEP) + ' 毫秒選單沒有在滾');
    const { exit } = process;
    const { write } = process.stdout;
    let code = null;
    process.exit = (value) => { code = value ?? 0; };
    process.stdout.write = () => true;
    try {
      T.capBegin();
      process.stdin.emit('keypress', 'c', { name: 'c', ctrl: true });
      T.capEnd(null);
    } finally {
      process.exit = exit;
      process.stdout.write = write;
    }
    assert.equal(code, 0, code === null ? '按 Ctrl+C 沒有結束程式（process.exit 沒被叫）' : '按 Ctrl+C 的 exit code 是 ' + code + '，該是 0');
    const after = redrawsIn20s(run, clock);
    assert.equal(after, 0, '按 Ctrl+C 結束之後推了 20 秒，選單又自己重畫了 ' + after + ' 次');
  });
});

describe('MS4 不啟動的情況', () => {
  test('MS4a 暫停關掉（--audit、--preview）時不滾', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    T.setNoPause(true);
    const run = drive(clock);
    const first = frameDiff(run.first, T.menuLines(run.opts, run.items, 0));
    assert.equal(first, '', '暫停關掉（--audit、--preview）：第一幀跟沒滾的樣子不同：' + first);
    assert.equal(clock.armed, 0, '暫停關掉（--audit、--preview）：掛了 ' + clock.armed + ' 個計時器，該一個都沒有');
    await run.key(CR, 'return');
    await run.settled;
  });
  test('MS4b 輸入輸出不是終端、或正在收畫面時不滾', () => {
    const real = globalThis.setTimeout;
    let calls = 0;
    let piped = 0;
    let seen = [];
    const frames = [];
    globalThis.setTimeout = (...args) => { calls++; return real(...args); };
    try {
      /* 前半：明確標成不是終端（管線），寫出去的收起來看 */
      withStdio(false, (chunk) => { frames.push(String(chunk)); return true; }, () => {
        T.select({ ...OPTS, items: ITEMS() });
        process.stdin.emit('keypress', CR, { name: 'return' });
      });
      piped = calls;
      asTerminal(() => {
        T.capBegin();
        T.select({ ...OPTS, items: ITEMS() });
        seen = T.capEnd(null);
        process.stdin.emit('keypress', CR, { name: 'return' });
      });
    } finally {
      globalThis.setTimeout = real;
    }
    const captured = calls - piped;
    assert.ok(frames.join('').includes('推出產品、…'), '輸入輸出不是終端（管線）：印出來的游標那一列不是沒滾的樣子（沒截成「推出產品、…」）');
    assert.equal(piped, 0, '輸入輸出不是終端（管線）：叫了 ' + piped + ' 次 setTimeout（掛了計時器）');
    const frame = frameDiff(seen, T.menuLines({ ...OPTS, items: ITEMS() }, ITEMS(), 0));
    assert.equal(frame, '', '標成終端、但正在收畫面：收到的跟沒滾的樣子不同：' + frame);
    assert.equal(captured, 0, '標成終端、但正在收畫面：叫了 ' + captured + ' 次 setTimeout（掛了計時器）');
  });
});

describe('MS5 終端寬度中途變了', () => {
  test('MS5 終端寬度中途變了，從頭算', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock);
    run.at(DELAY + 3 * STEP);
    fixTerm(60, 24);
    try {
      const base = settled(run, 0);
      const frame = frameDiff(framesOf(run.at(DELAY + 4 * STEP), base.length).pop() || [], base);
      assert.equal(frame, '', '寬度從 46 欄變成 60 欄之後那一幀，不是新寬度一停上去的樣子：' + frame);
      assertStart(run, clock, base, '寬度變成 60 欄');
    } finally {
      fixTerm(46, 24);
      U.syncW();
    }
    await run.key(CR, 'return');
    await run.settled;
  });
});

describe('MS6 真的計時器', () => {
  test('MS6 真的計時器還掛著，行程照樣結束（unref）', () => {
    const real = globalThis.setTimeout;
    const handles = [];
    globalThis.setTimeout = (...args) => { const handle = real(...args); handles.push(handle); return handle; };
    try {
      asTerminal(() => {
        T.select({ ...OPTS, items: ITEMS() });
        process.stdin.emit('keypress', CR, { name: 'return' });
      });
    } finally {
      globalThis.setTimeout = real;
    }
    assert.equal(handles.length, 1, '輸入輸出是終端時，第一次畫該掛 1 個真的計時器，實際掛了 ' + handles.length + ' 個');
    assert.equal(handles[0].hasRef(), false, '掛上的真的計時器會讓行程不結束（沒有 unref）');
  });
});

describe('MS7 ASCII 相容模式', () => {
  test('MS7a 相容模式下也滾：一停上去名字就完整，停住 0.95 秒才第一次動', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    T.setSafe(true);
    const run = drive(clock);
    const row = cursorRow(run.first);
    assert.ok(row.includes('推出產品、規模變現  資金'),
      'ASCII 相容模式：一停上去游標那一列是「' + row.trim() + '」，該是完整的名字「推出產品、規模變現」空兩格接提示');
    assertStart(run, clock, run.first, 'ASCII 相容模式下停住');
    await run.key(CR, 'return');
    await run.settled;
    /* 換了時鐘就不看是不是終端；玩家的終端走的是真的時鐘那一支：標成終端、不換時鐘，一停上去也要掛上滾動的計時器 */
    T.setScrollClock(null);
    const real = globalThis.setTimeout;
    let armed = 0;
    globalThis.setTimeout = (...args) => { armed++; return real(...args); };
    try {
      asTerminal(() => {
        T.select({ ...OPTS, items: ITEMS() });
        process.stdin.emit('keypress', CR, { name: 'return' });
      });
    } finally {
      globalThis.setTimeout = real;
    }
    assert.equal(armed, 1,
      'ASCII 相容模式、標成終端、用真的時鐘：一停上去該掛 1 個滾動的計時器，實際掛了 ' + armed + ' 個（玩家的終端上不會滾）');
  });
  test('MS7b 相容模式下 Χρησμός 被切到哪一半都換成 ASCII，那一列寬度不變', () => {
    const word = asciiOf(WORD);
    const leaked = [];
    const wide = [];
    const resized = [];
    const unseen = [];
    for (const cell of WORD_CELLS) {
      const frames = asciiCell(cell);
      /* 停在第 0 欄的那一幀照沒滾的樣子截（尾巴留著「…」），可以窄一欄；開始滾之後每一幀都切成一樣寬 */
      const moving = frames.findIndex(({ body }) => body !== frames[0].body);
      const width = moving < 0 ? 0 : displayWidth(frames[moving].line);
      frames.forEach(({ line, body }, n) => {
        const cols = displayWidth(line);
        if (GREEK.test(line)) leaked.push(cell.what + '第 ' + (n + 1) + ' 幀是「' + line.trim() + '」');
        if (cols > U.screenW) wide.push(cell.what + '第 ' + (n + 1) + ' 幀 ' + cols + ' 欄');
        if (body !== frames[0].body && cols !== width) {
          resized.push(cell.what + '第 ' + (n + 1) + ' 幀 ' + cols + ' 欄（開始滾的那一幀 ' + width + ' 欄）');
        }
      });
      if (!frames.some(({ body }) => cutWord(body, word))) unseen.push(cell.what);
    }
    assert.deepEqual(leaked, [], '相容模式下送到終端的字裡還有沒換成 ASCII 的希臘字母（' + WORD + ' 被切成半截）：' + listed(leaked));
    assert.deepEqual(wide, [], '相容模式下有一幀那一列超過版面寬 ' + U.screenW + ' 欄：' + listed(wide));
    assert.deepEqual(resized, [], '相容模式下滾起來之後那一列寬度變了：' + listed(resized));
    assert.deepEqual(unseen, [], '這幾格滾了一整圈，沒有一幀把「' + word + '」切成半截，這一條沒量到要量的東西：' + unseen.join('、'));
  });
  test('MS7c 相容模式下滾到尾巴，看得到最後一個字', () => {
    const short = [];
    for (const cell of WORD_CELLS) {
      const end = asciiOf(cell.text(cell.items())).slice(-4);
      const frames = asciiCell(cell);
      if (frames.some(({ body }) => body.trimEnd().endsWith(end))) continue;
      short.push(cell.what + '沒有一幀以「' + end + '」收尾，滾得最遠的那一幀收在「' + farthest(frames).trimEnd().slice(-8) + '」');
    }
    assert.deepEqual(short, [], '相容模式下滾到尾巴看不到最後幾個字：' + short.join('；'));
  });
  test('MS7d 沒開相容模式時，滾出來的每一幀照原來的字畫，一個字都不換', async () => {
    const clock = fakeClock();
    T.setScrollClock(clock.api);
    const run = drive(clock, { items: [WORD_ITEM(), ITEMS()[1]] });
    const got = changed([run.first, ...framesOf(run.at(19999), run.first.length)]);
    const plan = T.scrollPlan(run.opts, run.items, 0);
    const want = [];
    for (let ms = 0; ms < 20000; ms = T.scrollAt(plan, ms).next) {
      want.push(T.menuLines(run.opts, run.items, 0, T.scrollAt(plan, ms)));
    }
    const n = want.findIndex((frame, k) => !got[k] || frameDiff(got[k], frame) !== '');
    assert.equal(n, -1, n < 0 ? '' : '沒開相容模式時，select 畫的第 ' + (n + 1) + ' 幀' +
      (got[n] ? frameDiff(got[n], want[n]) : '沒畫出來') + '（該照原來的字、照時間表畫）');
    assert.equal(got.length, want.length,
      '沒開相容模式時，20 秒裡 select 畫了 ' + got.length + ' 種幀，照時間表該是 ' + want.length + ' 種');
    /* 上面比的那一幀也是 menuLines 畫的：換字漏進 menuLines 的話兩邊一起換、比不出來，所以再直接看字 */
    const ascii = asciiOf(WORD);
    const swapped = got.map((frame, k) => (strip(frame.join(CR)).includes(ascii) ? '第 ' + (k + 1) + ' 幀' : '')).filter(Boolean);
    assert.deepEqual(swapped, [], '沒開相容模式時，畫出來的幀裡有只有相容模式才換的「' + ascii + '」：' + listed(swapped));
    await run.key(CR, 'return');
    await run.settled;
  });
});
