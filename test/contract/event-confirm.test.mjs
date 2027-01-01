import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, fixTerm } from '../helpers.mjs';

/*
 * 事件的選擇畫面只有數字鍵能選。
 *
 * 翻頁的 Enter 跟做決定的 Enter 是同一個鍵，而事件的決定是不可逆的 ——
 * 一次誤觸就是一個存檔。select() 的 confirm: 'number' 把 Enter 拔掉。
 * 底下那一行提示分兩句：有內文的選項頁（帶 back，按 ← 回去讀內文）是
 * 「↑/↓ 看說明 · 數字鍵確認選擇 · ← 回上一頁」；只有選單說明、沒有內文的（公開呼籲）
 * 是「↑/↓ 看選項說明 · 請用數字鍵確認你的選擇」。
 *
 * 「confirm: number 的兩件事」那一組：兩句在最窄的終端都放得下、--ascii 下 ← 換成 <；
 * 旗標開著的時候 Enter 真的不生效，而 ↑/↓ 與數字鍵照舊；旗標沒開的選單
 * （行動選單有 11~14 項，數字直選本來就到不了第 10 項）Enter 一定要還能按。
 *
 * 「六個事件入口全部只有數字鍵能選」那一組：entries() 驅動的六個入口全部帶著旗標，
 * 有內文的五個還帶著 back —— 少接一個不會當掉，只會讓那一頁按 Enter 照樣送出、或安靜地少一條回內文的路。
 * 它驅動真的畫面，不是掃原始碼：漏掉的時候，畫面上那一行提示就不一樣。
 * 共管簽署的決定頁不在這六個裡，它由 accord-sign.test.mjs 另外驅動；← 的來回在 choice-back.test.mjs。
 *
 * 「一次不可逆的七頁只有數字鍵能選」那一組，一次不可逆的頁都掛上這個旗標：神諭與磐石有內文、提示行是 ← 那一句；
 * 台北兩期、星際之門兩期與主動來信的招募沒有內文、是數字鍵那一句。同樣驅動真的畫面，Enter 按不動。
 *
 * 注意：這一檔不能 enableAuto()。AUTO 下 select() 自己選、out() 是空操作，
 * 兩件事都會讓這裡什麼都量不到。
 */

const U = await import('../../src/core/util.mjs');
const { strip } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { choiceEvent } = await import('../../src/events.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { INCIDENTS, respondToIncident } = await import('../../src/incidents.mjs');
const { dawnContactEvent, opaquePlanEvent } = await import('../../src/historics/historics-1.mjs');
const { openSourceEvent } = await import('../../src/storylines/opensource.mjs');
const { oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { patronEvent } = await import('../../src/storylines/patron.mjs');
const { taipeiLine } = await import('../../src/storylines/taipei.mjs');
const { stargateOffer, stargatePhase2 } = await import('../../src/storylines/stargate.mjs');
const { recruitOffer } = await import('../../src/roster.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

/*
 * 定稿的四行。含前面兩格縮排，有內文的那一句 42 顯示欄、數字鍵那一句 41、
 * 帶 back 而 Enter 還在的那一句（結束選單）36；一般選單那一行只比前半句。
 */
const EVENT_HINT = '↑/↓ 看說明 · 數字鍵確認選擇 · ← 回上一頁';
const NUMBER_HINT = '↑/↓ 看選項說明 · 請用數字鍵確認你的選擇';
const ENTER_BACK_HINT = '↑/↓ 移動 · Enter 確認 · ← 回上一頁';
const MENU_HINT = '↑/↓ 移動 · Enter 確認';

const CR = String.fromCharCode(13);
const tick = () => new Promise((r) => setTimeout(r, 1));
const press = (str, name) => process.stdin.emit('keypress', str, { name });
const ITEMS = [
  { label: '第一項', value: 'a', tag: '第一項的說明' },
  { label: '第二項', value: 'b', tag: '第二項的說明' },
  { label: '第三項', value: 'c', tag: '第三項的說明' },
];

/** 畫出來的每一種提示行（去色、去縮排、去重）。 */
const hintsIn = (lines) => [...new Set(lines
  .map((l) => strip(l).trim())
  .filter((l) => l.startsWith('↑/↓')))];

/** 游標停在哪一列 —— ❯ 那一行的標籤。 */
const cursorIn = (lines) => lines.map(strip).filter((l) => l.includes('❯')).pop();

/* ═══════════ 旗標本身 ═══════════ */

describe('confirm: number 的兩件事', () => {
  test('選單的提示行分三句，看按 ← 能不能回內文、按 Enter 能不能送出', () => {
    fixTerm(40, 44);
    U.syncW();
    const menu = { title: '你要怎麼做？', allowQuit: false, confirm: 'number' };
    const lines = T.menuLines({ ...menu, back: async () => {} }, ITEMS, 0);
    const last = strip(lines[lines.length - 1]);
    assert.equal(last.trim(), EVENT_HINT);
    const plain = T.menuLines(menu, ITEMS, 0);
    assert.equal(strip(plain[plain.length - 1]).trim(), NUMBER_HINT, '沒有內文可回的選項頁，提示行照舊');
    const enter = T.menuLines({ title: '接下來？', allowQuit: false, back: async () => {} }, ITEMS, 0);
    const enterLast = strip(enter[enter.length - 1]);
    assert.equal(enterLast.trim(), ENTER_BACK_HINT, '帶 back、Enter 還在的選單');
    fixTerm(100, 44);
    U.syncW();
  });

  test('帶 back 的兩句提示行，在最窄的終端放得下', () => {
    fixTerm(40, 44);
    U.syncW();
    assert.equal(U.screenW, 44, 'screenW 的下限應該是 44');
    const menu = { title: '你要怎麼做？', allowQuit: false, confirm: 'number' };
    const lines = T.menuLines({ ...menu, back: async () => {} }, ITEMS, 0);
    const last = strip(lines[lines.length - 1]);
    assert.ok(U.displayWidth(last) <= U.screenW,
      `提示行 ${U.displayWidth(last)} 欄，超過 ${U.screenW} 欄 —— paint() 是從上面砍的`);
    const enter = T.menuLines({ title: '接下來？', allowQuit: false, back: async () => {} }, ITEMS, 0);
    const enterLast = strip(enter[enter.length - 1]);
    assert.equal(U.displayWidth(enterLast), 36, '帶 back、Enter 還在的那一句含縮排應該是 36 欄');
    fixTerm(100, 44);
    U.syncW();
  });

  test('--ascii 時，提示行的 ← 換成 <', () => {
    fixTerm(40, 44);
    U.syncW();
    const menu = { title: '你要怎麼做？', allowQuit: false, confirm: 'number' };
    const lines = T.menuLines({ ...menu, back: async () => {} }, ITEMS, 0);
    const written = [];
    const write = process.stdout.write;
    const was = T.SAFE;
    T.setSafe(true);
    process.stdout.write = (chunk) => { written.push(String(chunk)); return true; };
    try {
      T.out(lines[lines.length - 1]);
      T.flush();
    } finally {
      process.stdout.write = write;
      T.setSafe(was);
    }
    const ascii = strip(written.join(''));
    assert.ok(!ascii.includes('←') && ascii.includes('<'), '--ascii 下 ← 沒有換成 <：' + JSON.stringify(ascii));
    fixTerm(100, 44);
    U.syncW();
  });

  test('沒帶旗標的選單，提示行照舊寫 Enter', () => {
    const lines = T.menuLines({ title: '這一季，你要做什麼？' }, ITEMS, 0);
    assert.ok(strip(lines[lines.length - 1]).includes(MENU_HINT),
      '選單隨時回得去，Enter 不該被拔掉');
  });

  test('按三次 Enter 都不生效，數字鍵才確認', async () => {
    T.capBegin();
    let done = false;
    let value;
    const p = T.select({ title: '你要怎麼做？', allowQuit: false, confirm: 'number', items: ITEMS })
      .then((v) => { done = true; value = v; });
    for (let i = 0; i < 3; i++) { await tick(); press(CR, 'return'); }
    await tick();
    const committed = done;
    press('2', '2');
    await tick();
    T.capEnd(null);
    assert.equal(committed, false, '事件的選擇畫面不該接受 Enter');
    await p;
    assert.equal(value, 'b', '數字鍵 2 應該選到第二項');
  });

  test('↑/↓ 還在 —— 那是唯一讀得到選項說明的方式', async () => {
    T.capBegin();
    let done = false;
    const p = T.select({ title: '你要怎麼做？', allowQuit: false, confirm: 'number', items: ITEMS })
      .then(() => { done = true; });
    await tick();
    const first = cursorIn(T.capEnd(null));
    T.capBegin();
    press(undefined, 'down');
    await tick();
    const moved = cursorIn(T.capEnd(null));
    T.capBegin();
    press('1', '1');
    await tick();
    T.capEnd(null);
    await p;
    assert.ok(done);
    assert.ok(first && moved && first !== moved, `↓ 之後游標沒有移動：${first}`);
    assert.ok(moved.includes('第二項'), `↓ 應該停在第二項，實際是 ${moved}`);
  });

  test('沒帶旗標的選單，Enter 還是按得下去', async () => {
    T.capBegin();
    let value;
    const p = T.select({ title: '這一季，你要做什麼？', items: ITEMS }).then((v) => { value = v; });
    await tick();
    press(CR, 'return');
    await tick();
    T.capEnd(null);
    await p;
    assert.equal(value, 'a', '行動選單有 11~14 項，數字直選到不了第 10 項之後 —— Enter 是唯一的確認鍵');
  });
});

/* ═══════════ 六個事件入口 ═══════════ */

/**
 * 驅動一個會停在 select() 的畫面：先按三次 Enter，再用數字收尾。
 * 回傳選單出現時畫過的提示行，以及 Enter 有沒有把它按掉。
 */
async function probe(fn) {
  T.capBegin();
  let done = false;
  const settle = () => { done = true; };
  const p = Promise.resolve().then(fn).then(settle, settle);
  for (let i = 0; i < 40 && !done; i++) await tick();
  const opened = T.capEnd(null);
  T.capBegin();
  let committed = false;
  if (!done) {
    for (let i = 0; i < 3 && !done; i++) { press(CR, 'return'); await tick(); }
    committed = done;
  }
  for (let i = 0; i < 90 && !done; i++) { press(String(1 + i % 3), String(1 + i % 3)); await tick(); }
  T.capEnd(null);
  process.stdin.removeAllListeners('keypress');
  if (done) await p;
  return { hints: hintsIn(opened), committed, done };
}

/** 帶出場機率的入口：重設閘門重試，直到它真的停在選單上。 */
async function probeUntilOpen(name, state, reset, fn) {
  for (let i = 0; i < 300; i++) {
    reset(state);
    const r = await probe(() => fn(state));
    if (r.hints.length) return r;
  }
  throw new Error(name + ' 三百次都沒有停在選單上，探針壞了');
}

const eventState = () => makeState({ cap: 60, compute: 90, money: 5e9, turn: 30 });

async function entries() {
  const out = [];

  const ev = await eventState();
  out.push(['事件通用', await probe(() => choiceEvent(ev, MINOR[0], {}, 'minor'))]);

  /* fireIncident 的叫法：帶剛演完的那一則（傳給 eventScreen 的那個物件） */
  const inc = await eventState();
  const shown = INCIDENTS[2][0];
  const story = { kicker: '事故 · 嚴重', title: shown.t, body: shown.b, ref: shown.r, color: U.C.Yel,
    fx: ['公眾信任、資金、董事會信心下降；全球監管上升'] };
  out.push(['事故揭露', await probe(() => respondToIncident(inc, 2, null, story))]);

  const appeal = ACTIONS.find((a) => a.id === 'appeal');
  assert.ok(appeal, '找不到公開呼籲這個行動');
  const ap = await eventState();
  out.push(['公開呼籲', await probe(() => appeal.run(ap))]);

  const os = await eventState();
  out.push(['開源提案', await probeUntilOpen('開源提案', os, (s) => { s.osCd = 0; }, openSourceEvent)]);

  const op = await eventState();
  out.push(['看不懂的方案', await probeUntilOpen('看不懂的方案', op, (s) => {
    delete s.seen.opaquePlan;
    s.seen.opaquePlanSeed = 1;
  }, opaquePlanEvent)]);

  const dc = await eventState();
  dc.dawn.revealed = true;
  dc.dawn.cap = 40;
  out.push(['一場會面', await probeUntilOpen('一場會面', dc, (s) => {
    delete s.seen.dawnContact;
    s.seen.dawnContactSeed = 1;
  }, dawnContactEvent)]);

  return out;
}

describe('六個事件入口全部只有數字鍵能選', () => {
  test('有內文的五個是 ← 那一句、公開呼籲是數字鍵那一句，而且 Enter 按不動', async () => {
    const bad = [];
    const list = await entries();
    assert.equal(list.length, 6, `只驅動到 ${list.length} 個入口，探針壞了`);
    for (const [name, r] of list) {
      const want = name === '公開呼籲' ? NUMBER_HINT : EVENT_HINT;
      if (r.committed) bad.push(`${name}：Enter 把它按掉了`);
      if (r.hints.length !== 1 || r.hints[0] !== want) {
        bad.push(`${name}：提示行是 ${JSON.stringify(r.hints)}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* 一次不可逆的那七頁：[名字, 要的提示行, 跑到停在選單上] */
async function irreversible() {
  const out = [];
  const or = await eventState();
  for (const rival of or.rivals) rival.cap = 30;
  out.push(['神諭', EVENT_HINT, await probe(() => oracleEvent(or))]);

  const pt = await eventState();
  Object.assign(pt, { incidents: 0, openReports: 1 });
  out.push(['磐石', EVENT_HINT, await probe(() => patronEvent(pt))]);

  const tp1 = await eventState();
  Object.assign(tp1, { origin: 'taipei', taipeiPhase: 0, taipeiDeclined: 0 });
  out.push(['台北第一期', NUMBER_HINT, await probe(() => taipeiLine(tp1))]);

  const tp2 = await eventState();
  Object.assign(tp2, { origin: 'taipei', taipeiPhase: 1, taipeiDeclined: 0, stage: 5 });
  out.push(['台北第二期', NUMBER_HINT, await probe(() => taipeiLine(tp2))]);

  const sg1 = await eventState();
  out.push(['星際之門第一期', NUMBER_HINT, await probe(() => stargateOffer(sg1))]);

  const sg2 = await eventState();
  Object.assign(sg2, { stargate: true, stargate2: false, stage: 4 });
  out.push(['星際之門第二期', NUMBER_HINT, await probe(() => stargatePhase2(sg2))]);

  const rc = await eventState();
  out.push(['主動來信', NUMBER_HINT, await probeUntilOpen('主動來信', rc, () => {}, recruitOffer)]);
  return out;
}

describe('一次不可逆的七頁只有數字鍵能選', () => {
  test('神諭、磐石是 ← 那一句，台北兩期、星際之門兩期、主動來信是數字鍵那一句，而且 Enter 按不動', async () => {
    const bad = [];
    const list = await irreversible();
    assert.equal(list.length, 7, `只驅動到 ${list.length} 頁，探針壞了`);
    for (const [name, want, r] of list) {
      if (!r.hints.length) bad.push(`${name}：沒有停在選單上`);
      if (r.committed) bad.push(`${name}：Enter 把它按掉了`);
      if (r.hints.length && (r.hints.length !== 1 || r.hints[0] !== want)) bad.push(`${name}：提示行是 ${JSON.stringify(r.hints)}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});
