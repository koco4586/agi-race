import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 五位真實研究者以顧問的形式出現：他們留在名冊陣列裡、多帶 advisor 旗標，數值照整份名冊算，
 * 畫面上不算研究員；畫到他們虛構情節的畫面帶虛構聲明，儀表板「Dean 說」只印他說過的話、帶出處。
 *
 *   A1  旗標：四位的 m 與 Sanjay 推進名冊那一筆帶 advisor；虛構傳奇、併完的 ROSTER、瑞德都沒有；
 *       四位的考據不寫「以上為真實事實」
 *   A2  數值照整份名冊：一位顧問加兩位研究員的加總，等於三位都當研究員算的；研究員與顧問照名冊順序分開；
 *       真人名冊那一筆沒有 cap（能力是到來那一次給的）
 *   A3  時間線不寫加入：到來那一頁停在抉擇頁、按合作之後，四位那一筆是 advisorTl、帶 real；虛構傳奇照舊
 *       「X 加入了 Prophecy」；Sanjay 那一筆（runPending）帶 real、附註沒有「加入」；real 的框與列跟拿掉 real 的同一筆畫得一樣；
 *       時間線的一頁有 real 的條目，標題尺下面、第一筆之前恰好一行灰字聲明，沒有就沒有，那一行算進分頁
 *   A4  名冊頁：研究員清單只列研究員，底下一行說明研究員是虛構的（沒有研究員也印）；顧問一段：現任的印效果行、
 *       不印道德星等，結束合作的排在現任之後、一行、印合作結束、不印效果行與「現在在」，段尾白字聲明；
 *       「已離職」只列研究員；沒有現任、只有結束合作的顧問時，顧問一段照印
 *   A5  人數：儀表板團隊列、查看資訊的選單提示、招募頁那一句都不算顧問；只有顧問時團隊列不畫
 *   A6  離職頁：只有顧問、兩種都有兩種畫面（兩種都有的頁，紅字那一行（留「現在在對手手上」、不用代名詞）緊接在
 *       研究員的去向後面、排在顧問那一行之前）；顧問那一份的抽亂數與數值跟拿掉旗標的同一個狀態逐項相同
 *   A7  「Dean 說」：語錄每一筆五欄齊、連結是網址、沒有舊的虛構句；那一行不帶虛構聲明、照「—— 場合，年份」
 *       印出處；譯句外面包一層引號，譯句自己以引號開頭的不再包（沒有「「）；pickDeanQuip 只抽一次亂數；
 *       放得下整句加出處就一字不截，放不下整行不印
 *   A8  人才虹吸：虹吸那一則與 DEAN_LORE 那一則推進 state.news 時帶 real、字不接標記，同一季其餘的新聞照舊是字串；
 *       虹吸那一筆時間線帶 real；字（含 Dean 那一頁的效果行）寫「顧問」、不寫「一起工作」
 *   A9  sleep_debt：名冊上有 Dean 時考據行上面是白字聲明，沒有就沒有
 *   A10 結局頁「你沒有走到的那些」念到真人，兩位之後一行白字聲明、一頁一次；都是虛構的就沒有
 *   A11 寬度與聲明：44 與 96 欄，時間線 real 的框、列與有總聲明的那一頁、名冊頁、三種離職頁、結局那一段不超寬，
 *       real 的列名字整個看得到；時間線 real 的框與列、兩位顧問那幾列與業界動態沒有逐行的標記（名冊頁、離職頁、
 *       結局那一段不核標記）；兩位顧問同一季結束合作，時間線上每一位的名字都整個看得到；
 *       虹吸那一則（名單上 tier ≤ 3 的每一位）與 DEAN_LORE 每一則走 newsRows 不超寬、跟同一句的字串折得一樣；
 *       季報的業界動態有 real 的新聞，第一則帶 real 的那一則前面恰好一行灰字聲明，沒有就沒有；整頁的白字每一頁一行
 *       （抉擇頁與合作之後那一頁各一）；聲明逐字是「本遊戲中現實人物的對白與情節均屬虛構」
 *   A12 回聲：rival_poach 與 badge_level3 念最後離開的那一位，那一位是顧問就不念，
 *       badge_level3 改印沒有人離開時那一段
 *   A13 顧問安排是合作那一項的說明文字：四位的 take.tag 是那一句（一到兩句、寫到「顧問」），不在 body 也不在 after；
 *       起點最後一段是 Hinton、Hassabis body 的最後一個元素（抉擇頁上緊接聲明）、Jeff 與 Bengio after 的最後一個元素
 *       （合作之後那一頁上緊接第一行效果行）；字裡沒有「加入」「入職」「到職」「員工」；44 與 96 欄抉擇頁游標停在合作
 *       那一項，底下的說明文字接起來是那一句、每一行不超寬，合作之後那一頁沒有那一句
 *
 * 這一檔不能 enableAuto()：無人值守下 out() 是空操作、select() 自己選，畫面一行都收不到。
 * 停在 select() 上的畫面從外面按鍵：掛上 keypress 監聽的那一刻就是它畫完一幀、在等鍵的時候。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng, wrap } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { FICTION_LINE } = await import('../../src/core/tables.mjs');
const { DEAN_LORE, DEAN_QUOTES, advisors, pickDeanQuip, recapLines, researchers } = await import('../../src/derive.mjs');
const { staffAlign, staffCap, sum } = await import('../../src/derive.mjs');
const { DEAN_FOLLOWUPS, REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { LEGENDS, grantLegend } = await import('../../src/legends/legends.mjs');
const { ADVISOR_WORDS, ROSTER, checkDefection, recruitOffer, rosterScreen } = await import('../../src/roster.mjs');
const { REID } = await import('../../src/storylines/reid.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { gameLoop } = await import('../../src/loop.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { bodyOf, newsRows, reportScreen } = await import('../../src/screens.mjs');
const { choiceEvent } = await import('../../src/events.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');
const { missedLines } = await import('../../src/missed.mjs');
const { tlEntryLines, tlPageLines, tlPaginate, tlRowH } = await import('../../src/timeline.mjs');

T.setNoPause(true);

const legendOf = (id) => REAL_LEGENDS.find((entry) => entry.id === id);
/* 名冊上的一位真人（m 的複本） */
const person = (id) => ({ ...legendOf(id).m });
/* Sanjay 在名冊上的那一筆：跑 dean_sanjay 的 fx 推進名冊的那一位 */
async function sanjayMember() {
  const state = await makeState();
  DEAN_FOLLOWUPS.dean_sanjay.fx(state);
  return state.staff.at(-1);
}
/* 兩位虛構研究員：林韻如（訓練）與 Okonkwo（對齊） */
const lin = () => ({ ...ROSTER[0] });
const oko = () => ({ ...ROSTER[3] });
/* 拿掉 advisor 的複本：同一個人當研究員算 */
const asResearcher = (member) => Object.fromEntries(Object.entries(member).filter(([key]) => key !== 'advisor'));
const yearOf = (date) => (String(date).match(/\d{4}/) || [''])[0];

/* 在指定欄數（與列數，預設 44）下跑 fn，跑完還原成 100 欄 44 列 */
async function atCols(cols, fn, rows = 44) {
  fixTerm(cols, rows);
  U.syncW();
  try {
    return await fn();
  } finally {
    fixTerm(100, 44);
    U.syncW();
  }
}

/* 跑 fn，收它畫出來的行（原樣，含色碼） */
async function draw(fn) {
  T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(null); }
  return lines;
}

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
/* 按一個字鍵（數字、q、行動選單上查看資訊的 h）：str 與 key.name 都是那個字 */
function press(key) {
  process.stdin.emit('keypress', key, { name: key });
}
/* 一幀上標籤含 label 的那一項的數字鍵；沒有就是 null（從最後面找：正在等鍵的選單一定在最後） */
function numberOf(frame, label) {
  const row = frame.map(strip).reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
  return row ? row.match(/(\d+)\.\s/)[1] : null;
}

/*
 * 跑 fn；每一次它停在 select() 上，把那一幀（去色碼）交給 next(frame) 決定按什麼鍵，回傳 null 就停。
 * 回傳每一幀，與最後一鍵之後到 fn 返回之間畫的行（rest）。
 */
async function drive(fn, next) {
  const frames = [];
  let done = false;
  let error;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 600 && !done && frames.length < 40; turn++) {
      await tick();
      if (done || !listening()) continue;
      const frame = T.capEnd(null).map(strip);
      T.capBegin();
      frames.push(frame);
      const key = next(frame);
      if (key === null) break;
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    rest = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames, rest };
}

/*
 * 跑一位人物到來那一頁：停在抉擇頁就按 1。回傳原樣（含色碼）的抉擇頁（停下來之前畫的每一行，含先翻過的內文頁）
 * 與合作之後那一頁（按下去之後畫的，數字鍵讓選單重畫的那一幀丟掉）；沒有停在抉擇頁，ask 是空的。
 */
async function choicePages(fn) {
  let done = false;
  let error;
  let ask = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  for (let turn = 0; turn < 600 && !done; turn++) {
    await tick();
    if (done || !listening()) continue;
    ask = T.capEnd(null);
    T.capBegin();
    press('1');
    T.capEnd(null);
    T.capBegin();
  }
  await run;
  const result = T.capEnd(null);
  process.stdin.removeAllListeners('keypress');
  assert.equal(error, undefined, String(error && error.stack));
  return { ask, result };
}

/* 一則抉擇頁：畫到選單、按第一項，回傳那一幀（含先翻過的內文頁） */
const choiceFrame = async (state, event) => (await drive(() => choiceEvent(state, event, null, 'minor'),
  (frame) => numberOf(frame, event.opts[0].label))).frames[0];

/* 去掉所有空白：折行會刪掉斷點上的半形空白，比對一段字要兩邊都去掉 */
const squash = (text) => text.replace(/\s+/g, '');

/* 離職：coverups 推到 2，sinceCoverups 0 的 loyal 那幾位這一季走 */
async function departure(staff, seed = 11) {
  const state = await makeState({ coverups: 2 });
  state.staff = staff;
  state.lostStaff = [];
  seedRng(seed);
  let lines;
  try { lines = await draw(() => checkDefection(state)); } finally { unseedRng(); }
  return { state, lines: lines.map(strip), raw: lines };
}

/* 一則人物的抉擇頁按第一項（合作）的那一鍵 */
const takeKey = (who) => (frame) => numberOf(frame, who.take.label);

/* 四位逐一 grantLegend、停在抉擇頁（只停一次）按合作之後，時間線上的最後一筆 */
async function grantEntries() {
  const got = [];
  for (const legend of REAL_LEGENDS) {
    const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
    const { frames } = await drive(() => grantLegend(state, legend), takeKey(legend));
    assert.equal(frames.length, 1, `${legend.id}：到來那一頁沒有停在抉擇頁`);
    got.push({ legend, entry: state.timeline.at(-1) });
  }
  return got;
}

/* 跑 runPending 演 Sanjay 那一筆、停在抉擇頁（只停一次）按合作，回傳時間線最後一筆 */
async function sanjayEntry() {
  const state = await makeState({ cap: 60, money: 1e6 });
  state.pending = [{ at: state.turn, id: 'dean_sanjay', data: {} }];
  const { frames } = await drive(() => runPending(state), takeKey(DEAN_FOLLOWUPS.dean_sanjay));
  assert.equal(frames.length, 1, 'Sanjay：到來那一頁沒有停在抉擇頁');
  return state.timeline.at(-1);
}

/* 時間線上畫成框的那幾種 */
const BOXES = ['rainbow', 'legend', 'historic', 'crimson'];
/* 同一筆拿掉 real */
const plainOf = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'real'));
/* 時間線上帶 real 的每一種：四位的框（Dean 彩虹框在第一個）、Sanjay 那一筆、人才虹吸那一筆、顧問結束合作那一筆 */
let realOnce = null;
const realEntries = () => (realOnce = realOnce || collectReal());
async function collectReal() {
  const grants = (await grantEntries()).map((one) => one.entry);
  const { siphon } = await siphonRuns();
  const { state } = await departure([{ ...person('jdean'), sinceCoverups: 0 }]);
  return [...grants, await sanjayEntry(), siphon.entry, state.timeline.at(-1)];
}

/*
 * 掃種子跑 tickEconomy（Dean 在、虹吸開著），收虹吸那一則（名單上那一位自己來）與 DEAN_LORE 那一則，
 * 以及同一季推進的其餘每一則（others）；掃一次就記住
 */
let siphonOnce = null;
const siphonRuns = () => (siphonOnce = siphonOnce || scanSiphon());
async function scanSiphon() {
  const got = { siphon: null, lore: null, others: [] };
  for (let seed = 1; seed <= 600 && !(got.siphon && got.lore); seed++) {
    const state = await makeState({ deanSiphon: true, cap: 60 });
    state.staff = [person('jdean')];
    state.news = [];
    state.log = [];
    seedRng(seed);
    try { tickEconomy(state); } finally { unseedRng(); }
    const member = state.staff.length > 1 ? state.staff.at(-1) : null;
    const siphon = member ? state.news.find((one) => strip(one).includes(member.name)) : undefined;
    if (siphon && !got.siphon) got.siphon = { member, news: siphon, entry: state.timeline.at(-1) };
    const lore = state.news.find((one) => DEAN_LORE.some((said) => strip(one).includes(said)));
    if (lore && !got.lore) got.lore = lore;
    got.others.push(...state.news.filter((one) => one !== siphon && one !== lore));
  }
  return got;
}

/*
 * 虹吸推進 state.news 的每一種：名單上 tier ≤ 3 的每一位各一則（名冊上放著其餘每一位，名單只剩他一個），
 * DEAN_LORE 每一句各一則（名冊上放著全部，名單是空的、走得到 DEAN_LORE 那一支）。都是 tickEconomy 推的原字串。
 */
let siphonNewsOnce = null;
const siphonNewsAll = () => (siphonNewsOnce = siphonNewsOnce || collectSiphonNews());
async function siphonTick(staff, seed) {
  const state = await makeState({ deanSiphon: true, cap: 60, trust: 90, incidents: 0 });
  state.staff = [person('jdean'), ...staff.map((member) => ({ ...member }))];
  state.news = [];
  state.log = [];
  seedRng(seed);
  try { tickEconomy(state); } finally { unseedRng(); }
  return state;
}
async function collectSiphonNews() {
  const pool = ROSTER.filter((member) => member.tier <= 3);
  const byMember = [];
  for (const member of pool) {
    const others = pool.filter((other) => other.id !== member.id);
    for (let seed = 1; seed <= 400; seed++) {
      const state = await siphonTick(others, seed);
      if (state.staff.at(-1).id !== member.id) continue;
      byMember.push({ member, news: state.news.find((one) => strip(one).includes(member.name)) });
      break;
    }
  }
  const lore = new Map();
  for (let seed = 1; seed <= 2000 && lore.size < DEAN_LORE.length; seed++) {
    const state = await siphonTick(pool, seed);
    for (const one of state.news) {
      const said = DEAN_LORE.find((line) => strip(one).includes(line));
      if (said && !lore.has(said)) lore.set(said, one);
    }
  }
  return { pool, byMember, lore: [...lore.values()] };
}

/* 結局那一段的空白終局：除了 keep 那幾位，其餘傳奇都記成條件成立過，所以只念 keep */
async function missedFor(keep) {
  const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
  const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  Object.assign(state, { cap: 0, align: 0, compute: 0, talent: 0, mood: 0, trust: 0, reg: 0, accord: 0,
    turn: 0, stage: 0, goodMilestones: 0, staff: [], debt: 100 });
  for (const who of [...LEGENDS, REID]) if (!keep.includes(who.id)) state.legendReady[who.id] = true;
  seedRng(20261002);
  try { return missedLines(state); } finally { unseedRng(); }
}

describe('A1 真人那幾筆帶 advisor 旗標，虛構的都沒有', () => {
  test('四位真人與 Sanjay 在名冊上的那一筆都帶 advisor 旗標', async () => {
    assert.equal(REAL_LEGENDS.length, 4, '真人傳奇不是四位：' + REAL_LEGENDS.map((legend) => legend.id).join('、'));
    assert.deepEqual(REAL_LEGENDS.map((legend) => legend.m.advisor), [true, true, true, true], '四位真人名冊那一筆（m）有一位沒帶 advisor');
    const state = await makeState();
    DEAN_FOLLOWUPS.dean_sanjay.fx(state);
    const sanjay = state.staff.at(-1);
    assert.equal(sanjay.id, 'sanjay', '前提：dean_sanjay 推進名冊的最後一位不是 Sanjay，是 ' + sanjay.id);
    assert.equal(sanjay.advisor, true, 'Sanjay 推進名冊那一筆沒帶 advisor');
  });

  test('虛構的傳奇、研究員與瑞德都不帶 advisor 旗標', () => {
    const fictional = [...LEGENDS.filter((legend) => !legend.real).map((legend) => legend.m), ...ROSTER, REID];
    assert.ok(fictional.length > 20, '虛構的那一份沒有收齊');
    const flaggedFiction = fictional.filter((member) => member.advisor).map((member) => member.id);
    assert.equal(flaggedFiction.length, 0, '虛構的人帶了 advisor：' + flaggedFiction.join('、'));
  });

  test('四位真人的考據不寫「以上為真實事實」', () => {
    const claimed = REAL_LEGENDS.filter((legend) => legend.ref.includes('以上為真實事實')).map((legend) => legend.id);
    assert.equal(claimed.length, 0, '真人的考據寫了「以上為真實事實」：' + claimed.join('、'));
  });
});

describe('A2 數值照整份名冊', () => {
  test('研究員與顧問分開列成兩份，照名冊的順序', async () => {
    const state = await makeState();
    state.staff = [lin(), person('jdean'), oko()];
    assert.deepEqual(researchers(state).map((member) => member.id), ['lin', 'okonkwo'], '研究員那一支不是照名冊順序、只列研究員');
    assert.deepEqual(advisors(state).map((member) => member.id), ['jdean'], '顧問那一支不是只列顧問');
  });

  test('一位顧問加兩位研究員的數值加總，等於三位都當研究員算的', async () => {
    const state = await makeState();
    state.staff = [lin(), person('jdean'), oko()];
    const totals = (st) => [staffCap(st), staffAlign(st), sum(st, 'money'), sum(st, 'talent'), sum(st, 'debtCut')];
    const flagged = totals(state);
    state.staff = state.staff.map(asResearcher);
    assert.deepEqual(flagged, totals(state), '一位顧問加兩位研究員的加總（能力、對齊、資金、人才、安全債減免）跟三位都當研究員算的不同');
    assert.ok(flagged[4] >= person('jdean').debtCut && person('jdean').debtCut > 0, '探針的顧問沒有安全債減免，量不到');
  });

  test('四位真人與 Sanjay 在名冊上的那一筆沒有 cap 欄位', async () => {
    const capped = [...REAL_LEGENDS.map((legend) => legend.m), await sanjayMember()].filter((member) => 'cap' in member);
    assert.equal(capped.length, 0, '真人名冊那一筆還有 cap：' + capped.map((member) => member.id).join('、'));
  });
});

describe('A3 時間線不寫加入', () => {
  test('時間線上真人那幾筆帶 real 標記、不寫「加入」；虛構傳奇那一筆照舊寫「加入」、不帶標記', async () => {
    for (const { legend, entry } of await grantEntries()) {
      assert.equal(typeof legend.advisorTl, 'string', `${legend.id}：沒有 advisorTl（時間線那一句）`);
      assert.ok(legend.advisorTl.includes(legend.m.name.split(' ').pop()), `${legend.id}：advisorTl 沒有名字`);
      assert.equal(entry.text, legend.advisorTl, `${legend.id}：時間線那一筆不是 advisorTl`);
      assert.equal(entry.real, true, `${legend.id}：時間線那一筆沒帶 real`);
      assert.ok(!entry.text.includes('加入'), `${legend.id}：時間線那一筆寫了「加入」：${entry.text}`);
      assert.equal(entry.note, legend.m.honor, `${legend.id}：時間線那一筆的附註不是他的頭銜`);
    }
    const fiction = LEGENDS.find((legend) => !legend.real && !legend.always);
    const state = await makeState({ cap: 60, money: 1e6 });
    const { frames } = await drive(() => grantLegend(state, fiction), takeKey(fiction));
    assert.equal(frames.length, 1, `${fiction.id}：沒有停在抉擇頁`);
    const entry = state.timeline.at(-1);
    assert.equal(entry.text, fiction.m.name + ' 加入了 Prophecy', `${fiction.id}：虛構傳奇的時間線那一筆不是照舊寫加入`);
    assert.equal(entry.real, undefined, `${fiction.id}：虛構傳奇的時間線那一筆帶了 real`);
    const sanjay = await sanjayEntry();
    assert.equal(sanjay.real, true, 'Sanjay 那一筆時間線沒帶 real');
    assert.ok(sanjay.note.includes('Sanjay'), 'Sanjay 那一筆時間線的附註沒有他的名字：' + sanjay.note);
    assert.ok(!sanjay.note.includes('加入'), 'Sanjay 那一筆時間線的附註寫了「加入」：' + sanjay.note);
  });

  test('real 的框與列跟拿掉 real 的同一筆畫得一樣（框放不下這一頁的寬度、截了頭銜的那一種除外）', async () => {
    const entries = await realEntries();
    for (const cols of [46, 98]) {
      await atCols(cols, () => {
        for (const entry of entries) {
          const real = tlEntryLines(entry);
          const plain = tlEntryLines(plainOf(entry));
          assert.equal(real.length, tlRowH(entry), `${cols} 欄：畫出來的行數跟 tlRowH 算的不同：${entry.text}`);
          const fits = plain.every((line) => displayWidth(strip(line)) <= U.screenW);
          if (fits || !BOXES.includes(entry.kind)) {
            assert.deepEqual(real, plain, `${cols} 欄：帶 real 跟拿掉 real 畫得不一樣：${entry.text}`);
            continue;
          }
          /* 截了頭銜的那一種：框的第一行（含名字）整句還在，整個框放得下 */
          assert.ok(strip(real[2]).includes(entry.y + ' Q' + entry.q + '　') && strip(real[2]).includes(entry.text),
            `${cols} 欄截到了第一行：${strip(real[2])}`);
          const wide = real.filter((line) => displayWidth(strip(line)) > U.screenW).map(strip);
          assert.equal(wide.length, 0, report(`${cols} 欄：截了頭銜的框還有超過版面寬的行（${entry.text}）`, wide));
        }
      });
    }
  });

  test('時間線的一頁：有 real 的條目，標題尺下面、第一筆之前恰好一行灰字聲明；拿掉 real 就沒有', async () => {
    const entries = await realEntries();
    const before = { y: 2027, q: 1, kind: 'milestone', text: '一個虛構的里程碑', note: '' };
    const rows = [before, ...entries];
    const state = await makeState();
    const lines = tlPageLines(state, rows, 0, 1, rows.length);
    const plain = tlPageLines(state, rows.map(plainOf), 0, 1, rows.length);
    assert.equal(lines.filter((line) => strip(line).includes(FICTION_LINE)).length, 1, '有 real 的那一頁，總聲明不是恰好一行');
    assert.equal(lines[3], '   ' + C.gray + FICTION_LINE + C.reset, '總聲明不在標題尺與空行之後、第一筆之前');
    assert.deepEqual([...lines.slice(0, 3), ...lines.slice(4)], plain, '多出來的不只那一行');
    assert.equal(plain.filter((line) => strip(line).includes(FICTION_LINE)).length, 0, '沒有 real 的頁也印了總聲明');
    const onlyPlain = tlPageLines(state, [before], 0, 1, 1);
    assert.ok(!onlyPlain.some((line) => strip(line).includes(FICTION_LINE)), '只有虛構條目的那一頁也印了總聲明');
  });

  test('總聲明那一行算進分頁：一頁的行數不超過預算；沒有 real 的時間線照舊', async () => {
    const [deanBox] = await realEntries();
    const row = { y: 2027, q: 1, kind: 'milestone', text: '一個虛構的里程碑', note: '' };
    /* 預算 7：一個框 6 行加一列 1 行剛好；框帶 real 時多一行總聲明，那一列要換到下一頁 */
    assert.deepEqual(tlPaginate([plainOf(deanBox), row], 7).map((page) => page.length), [2], '預算 7、框不帶 real：一個框加一列沒有排在同一頁');
    assert.deepEqual(tlPaginate([deanBox, row], 7).map((page) => page.length), [1, 1], '預算 7、框帶 real：多一行總聲明，那一列沒有換到下一頁');
    assert.deepEqual(tlPaginate([row, deanBox], 7).map((page) => page.length), [1, 1], '預算 7、列在前、框帶 real：框沒有換到下一頁');
    const entries = await realEntries();
    const mixed = [row, ...entries, row, plainOf(deanBox), ...entries.slice(0, 2), row];
    const state = await makeState();
    for (const budget of [7, 9, 13, 20]) {
      const pages = tlPaginate(mixed, budget);
      assert.equal(pages.flat().length, mixed.length, `預算 ${budget}：分頁之後的筆數跟原本的不同`);
      pages.forEach((page, at) => {
        const height = tlPageLines(state, page, at, pages.length, mixed.length).length - 5;
        assert.ok(height <= budget, `預算 ${budget}：第 ${at + 1} 頁 ${height} 行`);
      });
    }
  });
});

/* 名冊頁「已離職」那一段的每一行（段名之後到空行之前）；沒有這一段就是空陣列 */
const leftRows = (lines) => {
  const left = lines.indexOf('  已離職');
  if (left < 0) return [];
  const end = lines.indexOf('', left + 1);
  return lines.slice(left + 1, end < 0 ? lines.length : end);
};
const realNames = () => [...REAL_LEGENDS.map((legend) => legend.m.name), 'Sanjay Ghemawat'];

describe('A4 名冊頁把研究員與顧問分開列，顧問一段段尾印虛構聲明', () => {
  test('名冊頁的研究員清單只列研究員，底下一行說明研究員是虛構的', async () => {
    const state = await makeState({ riskSeen: true });
    state.staff = [lin(), person('jdean'), oko()];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const note = lines.findIndex((line) => line === '   ' + ADVISOR_WORDS.fictional);
    assert.ok(note > 0, '研究員清單底下沒有那一行說明');
    const list = lines.slice(0, note).join('\n');
    assert.ok(list.includes('林韻如') && list.includes('Dr. Amara Okonkwo'), '研究員清單少了研究員：' + list);
    assert.ok(!list.includes('Jeff Dean'), '顧問列進了研究員清單');
  });

  test('名冊頁的現任顧問自成一段、印效果行，道德星等只印在研究員那幾行', async () => {
    const state = await makeState({ riskSeen: true });
    state.staff = [lin(), person('jdean'), oko()];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const note = lines.findIndex((line) => line === '   ' + ADVISOR_WORDS.fictional);
    const section = lines.findIndex((line, at) => at > note && line === '  ' + ADVISOR_WORDS.section);
    const dean = lines.findIndex((line) => line.startsWith('   Jeff Dean'));
    assert.ok(section > note && dean > section, `顧問那一段不在說明之後：${section} ${dean}`);
    assert.ok(lines[dean + 1].includes('安全債 -' + person('jdean').debtCut + '/季'), `顧問那一段沒有效果行：${lines[dean + 1]}`);
    assert.ok(!lines[dean + 1].includes('訓練'), `顧問的效果行還有訓練乘數：${lines[dean + 1]}`);
    assert.ok(!/道德|★/.test(lines[dean]), `顧問那一段替真人評了道德：${lines[dean]}`);
    assert.ok(lines.find((line) => line.startsWith('   林韻如')).includes('道德 ★'), '研究員那一行的道德星等不見了');
  });

  test('名冊頁結束合作的顧問排在現任顧問之後，只印一行、不寫現在在哪', async () => {
    const state = await makeState({ riskSeen: true });
    state.staff = [lin(), person('jdean'), oko()];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const dean = lines.findIndex((line) => line.startsWith('   Jeff Dean'));
    const fiction = raw.findIndex((line) => line.includes(C.Wht + FICTION_LINE + C.reset));
    /* 結束合作的那一位：緊接在現任的兩行之後、一行，下一行就是段尾的白字聲明（沒有效果行） */
    const gone = lines.findIndex((line) => line.startsWith('   Geoffrey Hinton'));
    assert.equal(gone, dean + 2, `結束合作的那一位不在顧問那一段、現任之後：\n${lines.join('\n')}`);
    assert.ok(lines[gone].includes(ADVISOR_WORDS.ended) && !lines[gone].includes('現在在'), '結束合作的那一位沒有印合作結束、或印了現在在哪：' + lines[gone]);
    assert.equal(fiction, gone + 1, '結束合作的那一位底下不是段尾的白字聲明');
  });

  test('名冊頁顧問一段的最後一行是白字的虛構聲明，整頁只印一次', async () => {
    const state = await makeState({ riskSeen: true });
    state.staff = [lin(), person('jdean'), oko()];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const fiction = raw.findIndex((line) => line.includes(C.Wht + FICTION_LINE + C.reset));
    const gone = lines.findIndex((line) => line.startsWith('   Geoffrey Hinton'));
    assert.equal(fiction, gone + 1, '結束合作的那一位底下不是段尾的白字聲明');
    assert.equal(lines.filter((line) => line.includes(FICTION_LINE)).length, 1, '名冊頁的虛構聲明不是恰好一行');
  });

  test('名冊頁的「已離職」只列研究員，排在顧問一段之後', async () => {
    const state = await makeState({ riskSeen: true });
    state.staff = [lin(), person('jdean'), oko()];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const fiction = raw.findIndex((line) => line.includes(C.Wht + FICTION_LINE + C.reset));
    const left = lines.indexOf('  已離職');
    assert.ok(left > fiction, '已離職不在顧問那一段之後');
    const leftText = leftRows(lines).join('\n');
    assert.ok(leftText.includes('Sofia Brenner') && leftText.includes('現在在 Aurelian'), '已離職那一段少了離職的研究員或她的去向：' + leftText);
    for (const name of realNames()) assert.ok(!leftText.includes(name), `已離職列了真人：\n${leftText}`);
  });

  test('沒有現任顧問、只有結束合作的顧問：顧問一段照印（段名、一位一行、段尾白字），已離職只列研究員', async () => {
    const state = await makeState();
    state.staff = [lin(), oko()];
    state.lostStaff = [{ ...person('jdean'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian Systems' },
      { ...await sanjayMember(), wentTo: 'Heliacal Dynamics' }];
    const raw = await draw(() => rosterScreen(state));
    const lines = raw.map(strip);
    const note = lines.indexOf('   ' + ADVISOR_WORDS.fictional);
    const section = lines.findIndex((line, at) => at > note && line === '  ' + ADVISOR_WORDS.section);
    assert.ok(note > 0 && section > note, `沒有顧問那一段：\n${lines.join('\n')}`);
    const dean = lines.findIndex((line) => line.startsWith('   Jeff Dean'));
    const sanjay = lines.findIndex((line) => line.startsWith('   Sanjay Ghemawat'));
    assert.deepEqual([dean, sanjay], [section + 1, section + 2], '兩位結束合作的顧問沒有緊接在顧問段名之後：' + lines.join(' / '));
    for (const at of [dean, sanjay]) {
      assert.ok(lines[at].includes(ADVISOR_WORDS.ended) && !lines[at].includes('現在在'), '結束合作的顧問沒有印合作結束、或印了現在在哪：' + lines[at]);
    }
    assert.equal(raw.findIndex((line) => line.includes(C.Wht + FICTION_LINE + C.reset)), sanjay + 1, '段尾不是白字聲明');
    assert.equal(lines.filter((line) => line.includes(FICTION_LINE)).length, 1, '只有結束合作的顧問時，名冊頁的虛構聲明不是恰好一行');
    const leftText = leftRows(lines).join('\n');
    assert.ok(lines.indexOf('  已離職') > sanjay && leftText.includes('Sofia Brenner'), '已離職不在顧問那一段之後、或少了離職的研究員：' + lines.join(' / '));
    for (const name of realNames()) assert.ok(!leftText.includes(name), `已離職列了真人：\n${leftText}`);
  });

  test('沒有研究員：照舊那兩句，底下照印那一行說明', async () => {
    const state = await makeState();
    state.staff = [person('jdean')];
    const lines = (await draw(() => rosterScreen(state))).map(strip);
    const empty = lines.indexOf('   目前還沒有具名的頂尖研究員願意加入。');
    assert.ok(empty > 0, '沒有研究員時沒有印照舊那兩句：' + lines.join(' / '));
    assert.equal(lines[empty + 2], '   ' + ADVISOR_WORDS.fictional, '沒有研究員時，那兩句底下沒有印研究員是虛構的那一行說明');
  });
});

describe('A5 人數不算顧問', () => {
  test('儀表板團隊列只列研究員、只算研究員；只有顧問時整行不畫', async () => {
    const state = await makeState();
    state.staff = [person('jdean'), lin(), oko(), { ...ROSTER[1] }, { ...ROSTER[2] }];
    const team = header(state).map(strip).find((line) => line.startsWith('  團隊 '));
    assert.ok(team && !team.includes('Jeff Dean') && team.includes('林韻如'), '儀表板團隊那一行列了顧問或少了研究員：' + team);
    assert.ok(team.includes('等 4 位'), '儀表板團隊那一行的人數不是只算研究員（要「等 4 位」）：' + team);
    state.staff = [person('jdean'), person('hinton')];
    assert.equal(header(state).map(strip).find((line) => line.startsWith('  團隊 ')), undefined, '只有顧問時儀表板還畫了團隊那一行');
  });

  test('查看資訊的「團隊名冊」提示只算研究員', async () => {
    const state = await makeState({ money: 1e6 });
    state.staff = [person('jdean'), lin()];
    let hint = null;
    const script = [['這一季，你要做什麼？', 'info'], ['規則與能力等級表', '返回'],
      ['這一季，你要做什麼？', 'q'], ['確定要離開嗎？', '離開遊戲']];
    let step = 0;
    await drive(() => gameLoop(state), (frame) => {
      const [where, label] = script[step] || [];
      if (!where) return null;
      assert.ok(frame.some((line) => line.includes(where)), `第 ${step + 1} 步不在「${where}」`);
      if (where === '規則與能力等級表') hint = frame.find((line) => line.includes('團隊名冊'));
      step++;
      if (label === 'info') return 'h';
      return label === 'q' ? 'q' : numberOf(frame, label);
    });
    assert.equal(step, script.length, '探針沒有走完那四步（停在第 ' + (step + 1) + ' 步）');
    assert.ok(hint && hint.includes('1 位具名研究員'), '查看資訊的團隊名冊提示不是只算研究員（要 1 位具名研究員）：' + hint);
  });

  test('招募頁「名單上現在有 N 個名字」只算研究員', async () => {
    const state = await makeState({ money: 1e6, turn: 20 });
    state.staff = [person('jdean'), lin()];
    /* 種子 30 的第一個 rand() 是 0.9321，過得了 chance(0.86) 那一道 */
    seedRng(30);
    let got;
    try {
      got = await drive(() => recruitOffer(state), (frame) => numberOf(frame, '收下這個人'));
    } finally { unseedRng(); }
    assert.equal(got.frames.length, 1, '探針沒有走到招募那一頁');
    assert.equal(state.staff.length, 3, '招募之後名冊不是三位（Dean、林韻如與新來的那一位）');
    const line = got.rest.find((one) => one.includes('個名字'));
    assert.ok(line && line.includes('現在有 2 個名字'), '招募頁「名單上現在有 N 個名字」不是只算研究員（要 2 個）：' + line);
  });
});

describe('A6 顧問結束合作的離職頁不寫離開與去向，抽亂數與數值跟研究員一樣', () => {
  test('(a) 只有顧問：沒有「離開了 Prophecy」、官網與對手那一句，有白字聲明，時間線那一筆帶 real', async () => {
    const { state, lines, raw } = await departure([{ ...person('jdean'), sinceCoverups: 0 }]);
    assert.deepEqual(state.lostStaff.map((member) => member.id), ['jdean'], '前提：這一季走的不是只有 Dean');
    const text = lines.join('\n');
    assert.ok(lines.includes('  ' + ADVISOR_WORDS.title('Jeff Dean')), '只有顧問的離職頁標題不是結束合作那一句：' + text);
    for (const gone of ['離開了 Prophecy', '官網', '現在在對手手上', '門禁卡', '辭呈']) {
      assert.ok(!text.includes(gone), `整頁不該有「${gone}」：\n${text}`);
    }
    assert.ok(raw.some((line) => line.includes(C.Wht + FICTION_LINE + C.reset)), '沒有白字聲明');
    assert.ok(text.includes('今天一起沒有了'), '常駐效果那一行不見了');
    const entry = state.timeline.at(-1);
    assert.equal(entry.kind, 'leave', '顧問結束合作那一筆時間線不是 leave');
    assert.equal(entry.text, ADVISOR_WORDS.timeline('Jeff Dean'), '顧問結束合作那一筆時間線的字不是 ADVISOR_WORDS.timeline');
    assert.equal(entry.real, true, '顧問結束合作那一筆時間線沒帶 real');
  });

  test('(b) 兩種都有：研究員那幾行照舊，顧問另一行，時間線兩筆', async () => {
    const { state, lines, raw } = await departure([{ ...lin(), loyal: true, sinceCoverups: 0 },
      { ...person('jdean'), sinceCoverups: 0 }]);
    const text = lines.join('\n');
    assert.ok(lines.includes('  林韻如 離開了 Prophecy'), '兩種都有：研究員那一行沒有照舊印離開：' + text);
    assert.ok(lines.some((line) => line.includes('林韻如 三週後出現在 ')), '兩種都有：研究員的去向沒有照舊印：' + text);
    assert.ok(!lines.some((line) => line.includes('Jeff Dean 三週後')), '兩種都有：顧問也印了去向：' + text);
    assert.ok(squash(text).includes(squash(ADVISOR_WORDS.alsoLeft('Jeff Dean'))), '兩種都有：沒有顧問另一行：' + text);
    /* 紅字那一行留「現在在對手手上」、不用代名詞（走一個人、幾個人、男女都成立）；
       那一行其餘的字不逐字檢查是設計定的，這裡不寫死 */
    const taken = lines.findIndex((line) => line.includes('現在在對手手上'));
    assert.ok(taken >= 0 && !/[他她]/.test(lines[taken]), '紅字那一行沒有留「現在在對手手上」、或用了代名詞：' + text);
    /* 那一行只寫離開的研究員：緊接在研究員的去向後面，顧問的名字與常駐效果那一行都在它之後 */
    assert.equal(taken, lines.findLastIndex((line) => line.includes('三週後出現在 ')) + 1, '紅字那一行沒有緊接在研究員的去向後面：' + text);
    assert.ok(lines.findIndex((line) => line.includes('Jeff Dean')) > taken, '顧問的名字排在紅字那一行之前：' + text);
    assert.ok(lines.findIndex((line) => line.includes('今天一起沒有了')) > taken, '顧問的常駐效果那一行排在紅字那一行之前：' + text);
    assert.ok(raw.some((line) => line.includes(C.Wht + FICTION_LINE + C.reset)), '沒有白字聲明');
    const [first, second] = state.timeline.slice(-2);
    assert.equal(first.text, '林韻如 離開了 Prophecy', '兩種都有：研究員那一筆時間線不是照舊寫離開');
    assert.equal(first.real, undefined, '兩種都有：研究員那一筆時間線帶了 real');
    assert.ok(!first.note.includes('Jeff Dean'), '兩種都有：研究員那一筆時間線的附註提到顧問：' + first.note);
    assert.equal(second.text, ADVISOR_WORDS.timeline('Jeff Dean'), '兩種都有：顧問那一筆時間線的字不是 ADVISOR_WORDS.timeline');
    assert.equal(second.real, true, '兩種都有：顧問那一筆時間線沒帶 real');
  });

  test('(c) 顧問那一份跟拿掉旗標的同一個狀態：亂數、數值、對手、離職名單逐項相同', async () => {
    /* 只有 Dean 走（loyal、掩蓋兩次）；林韻如道德敏感度 0、機率 0，照擲骰，兩邊抽同一顆 */
    const after = async (flagged) => {
      const dean = { ...person('jdean'), sinceCoverups: 0 };
      const state = await makeState({ coverups: 2 });
      state.staff = [flagged ? dean : asResearcher(dean), { ...lin(), ethic: 0 }];
      state.lostStaff = [];
      seedRng(5);
      let next;
      try { await draw(() => checkDefection(state)); next = rand(); } finally { unseedRng(); }
      return [next, state.talent, state.trust, state.board, state.rivals.map((rival) => [rival.cap, rival.care]),
        state.lostStaff.map((member) => member.id), state.staff.map((member) => member.id)];
    };
    const flagged = await after(true);
    assert.deepEqual(flagged[5], ['jdean'], '探針不是只有顧問離開');
    assert.deepEqual(flagged, await after(false), '顧問那一份跟拿掉旗標的同一個狀態不同（下一顆亂數、人才、信任、董事會、對手、離職名單、名冊）');
  });
});

describe('A7 儀表板「Dean 說」只印他說過的話、照出處印', () => {
  test('(a)(b) 語錄每一筆五欄齊、連結是網址；沒有舊的虛構句', () => {
    assert.ok(Array.isArray(DEAN_QUOTES) && DEAN_QUOTES.length > 0, 'DEAN_QUOTES 不是陣列或是空的');
    for (const [at, quote] of DEAN_QUOTES.entries()) {
      for (const key of ['zh', 'en', 'venue', 'date', 'url']) {
        assert.equal(typeof quote[key], 'string', `第 ${at + 1} 筆的 ${key} 不是字串`);
        assert.ok(quote[key].trim().length > 0, `第 ${at + 1} 筆的 ${key} 是空的`);
      }
      assert.ok(/^https?:\/\//.test(quote.url), `第 ${at + 1} 筆的連結不是網址：${quote.url}`);
      assert.ok(yearOf(quote.date), `第 ${at + 1} 筆的日期讀不出年份：${quote.date}`);
      const all = Object.values(quote).join('');
      for (const old of ['Discovery Loop', '章程', '事故報告']) assert.ok(!all.includes(old), `第 ${at + 1} 筆有「${old}」`);
    }
  });

  test('儀表板「Dean 說」那一行放得下就整句加出處照印，放不下就整行不印', async () => {
    const state = await makeState({ deanSiphon: true });
    const seen = { fit: 0, gone: 0, quoted: 0 };
    for (const cols of [46, 98]) {
      await atCols(cols, () => {
        for (const quote of DEAN_QUOTES) {
          state.deanQuip = quote;
          const row = recapLines(state).map(strip).find((line) => line.includes('Dean 說'));
          /* 譯句自己以引號開頭（例：「耐心門檻」：…）的那一句外面不再包一層，其餘照舊包「」 */
          const quoted = quote.zh.startsWith('「');
          if (quoted) seen.quoted++;
          const full = '  Dean 說  ' + (quoted ? quote.zh : '「' + quote.zh + '」') + ' —— ' + quote.venue + '，' + yearOf(quote.date);
          if (displayWidth(full) <= U.screenW - 2) {
            assert.equal(row, full, `${cols} 欄：放得下卻沒有一字不截地印整句加出處`);
            seen.fit++;
          } else {
            assert.equal(row, undefined, `${cols} 欄放不下，不該印：${row}`);
            seen.gone++;
          }
        }
      });
    }
    assert.ok(seen.fit > 0 && seen.gone > 0 && seen.quoted > 0, `三支沒有都走到：${JSON.stringify(seen)}`);
  });

  test('儀表板「Dean 說」的譯句自己以引號開頭時，外面不再包一層引號', async () => {
    const state = await makeState({ deanSiphon: true });
    for (const cols of [46, 98]) {
      await atCols(cols, () => {
        for (const quote of DEAN_QUOTES) {
          state.deanQuip = quote;
          const row = recapLines(state).map(strip).find((line) => line.includes('Dean 說'));
          if (row) assert.ok(!row.includes('「「'), '兩層引號：' + row);
        }
      });
    }
  });

  test('儀表板「Dean 說」那一行不帶虛構聲明', async () => {
    const state = await makeState({ deanSiphon: true });
    for (const cols of [46, 98]) {
      await atCols(cols, () => {
        for (const quote of DEAN_QUOTES) {
          state.deanQuip = quote;
          const row = recapLines(state).map(strip).find((line) => line.includes('Dean 說'));
          if (row) assert.ok(!row.includes(FICTION_LINE) && !row.includes('虛構'), '「Dean 說」那一行帶了虛構聲明：' + row);
        }
      });
    }
  });

  test('(d) pickDeanQuip 只抽一次亂數，抽到的是池子裡的一筆', async () => {
    for (const [debt, risk, money, compute, cap] of [[0, 0, 1e6, 10, 10], [80, 90, 0, 200, 90]]) {
      const state = await makeState({ debt, risk, money, compute, cap });
      seedRng(3);
      let got;
      let next;
      try { got = pickDeanQuip(state); next = rand(); } finally { unseedRng(); }
      seedRng(3);
      let second;
      try { rand(); second = rand(); } finally { unseedRng(); }
      assert.equal(next, second, '抽完的下一個 rand() 不是同一顆種子的第二個值');
      assert.ok(DEAN_QUOTES.includes(got), 'pickDeanQuip 抽到的不是池子裡的一筆');
    }
  });
});

describe('A8 人才虹吸那一則帶 real、寫顧問，時間線那一筆也帶 real', () => {
  test('人才虹吸的兩則新聞與時間線那一筆都帶 real', async () => {
    const got = await siphonRuns();
    assert.ok(got.siphon && got.lore, '掃了 600 顆種子，兩支沒有都走到');
    assert.equal(got.siphon.news.real, true, '虹吸那一則沒有帶 real');
    assert.equal(got.lore.real, true, 'DEAN_LORE 那一則沒有帶 real');
    const { entry } = got.siphon;
    assert.equal(entry.real, true, '虹吸那一筆時間線沒帶 real');
  });

  test('跟人才虹吸同一季的其餘新聞照舊是字串，不帶 real', async () => {
    const got = await siphonRuns();
    assert.ok(got.siphon && got.lore, '掃了 600 顆種子，兩支沒有都走到');
    assert.ok(got.others.length > 0, '探針沒有收到同一季其餘的新聞');
    const notText = got.others.filter((one) => typeof one !== 'string').map(strip);
    assert.equal(notText.length, 0, report('同一季其餘的新聞不再是字串', notText));
  });

  test('人才虹吸的兩則新聞，字裡不接虛構標記', async () => {
    const got = await siphonRuns();
    assert.ok(got.siphon && got.lore, '掃了 600 顆種子，兩支沒有都走到');
    const news = strip(got.siphon.news);
    for (const one of [news, strip(got.lore)]) assert.ok(!one.includes('虛構'), `新聞接了標記：${one}`);
  });

  test('人才虹吸的新聞、時間線與 Dean 那一頁都寫「顧問」，不寫「一起工作」', async () => {
    const got = await siphonRuns();
    assert.ok(got.siphon && got.lore, '掃了 600 顆種子，兩支沒有都走到');
    const news = strip(got.siphon.news);
    assert.ok(news.includes('顧問') && !news.includes('一起工作'), '虹吸那一則沒寫顧問、或寫了一起工作：' + news);
    const { entry, member } = got.siphon;
    assert.ok(entry.text.includes(member.name) && entry.text.includes('顧問') && !entry.text.includes('一起工作'),
      '虹吸那一筆時間線沒有名字、沒寫顧問、或寫了一起工作：' + entry.text);
    const state = await makeState({ cap: 60 });
    state.staff = [person('jdean')];
    const row = legendOf('jdean').fx(state).map(strip).find((line) => line.includes('人才虹吸'));
    assert.ok(row && row.includes('顧問') && !row.includes('一起工作'), 'Dean 那一頁的人才虹吸效果行沒寫顧問、或寫了一起工作：' + row);
  });
});

describe('A9 sleep_debt 那一則：名冊上有 Dean 才在考據行上面印白字聲明', () => {
  test('名冊上有 Dean：考據行上面一行是白字聲明；沒有 Dean：沒有', async () => {
    const event = MINOR.find((one) => one.id === 'sleep_debt');
    for (const [staff, real] of [[[person('jdean')], true], [[lin()], false]]) {
      const state = await makeState({ turn: 20 });
      state.staff = staff;
      const frame = await choiceFrame(state, event);
      const at = frame.findIndex((line) => line.includes(FICTION_LINE));
      if (!real) { assert.equal(at, -1, '沒有 Dean 也印了聲明'); continue; }
      assert.ok(at > 0, '有 Dean 卻沒有聲明');
      assert.equal(frame[at - 1], '', '聲明上面一行不是空行');
      assert.equal(frame.filter((line) => line.includes(FICTION_LINE)).length, 1, '有 Dean 的那一頁，聲明不是恰好一行');
      const next = frame.slice(at + 1).find((line) => /^ {3}\S/.test(line));
      assert.ok(next && next.startsWith('   考據　'), `聲明之後第一行內文不是考據：${next}`);
    }
  });
});

describe('A10 結局頁念到真人', () => {
  test('念到真人：兩位之後一行白字聲明、一頁一次；都是虛構的：沒有', async () => {
    for (const [keep, real] of [[['hinton', 'bengio'], true], [['hinton', 'voloshin'], true],
      [['voloshin', 'yoon'], false]]) {
      const lines = await missedFor(keep);
      const text = lines.map(strip);
      const named = keep.map((id) => text.findIndex((line) => line.startsWith('   ' + [...LEGENDS, REID]
        .find((who) => who.id === id).m.name)));
      assert.ok(named.every((at) => at > 0), `${keep}：沒有念到這兩位`);
      const at = lines.findIndex((line) => line.includes(C.Wht + FICTION_LINE + C.reset));
      if (!real) { assert.equal(at, -1, `${keep}：都是虛構的也印了聲明`); continue; }
      assert.ok(at > Math.max(...named), `${keep}：聲明不在兩位之後`);
      assert.equal(text.filter((line) => line.includes(FICTION_LINE)).length, 1, `${keep}：結局那一段的聲明不是恰好一行`);
      assert.ok(at < text.findIndex((line) => line.includes('件事，這一局沒有發生')), `${keep}：聲明不在歷史級那一段之前`);
    }
  });
});

/* 一份季報（只有業界動態）：畫出來的每一行（原樣，含色碼）與「業界動態」那一行之後的每一行 */
async function newsBlock(news) {
  const state = await makeState();
  state.log = [];
  state.news = [...news];
  const lines = await draw(() => reportScreen(state, '季度結算'));
  const at = lines.findIndex((line) => strip(line) === '  業界動態');
  assert.ok(at > 0, '季報沒有業界動態那一段');
  return { lines, after: lines.slice(at + 1) };
}
const countLine = (lines) => lines.filter((line) => strip(line).includes(FICTION_LINE)).length;

/*
 * 窄欄下真人會出現的每一種畫面，同一個欄數畫一次就記住（A11 那兩條讀同一份，探針很貴）：
 *   width     那一個欄數的版面寬度
 *   seen      量寬度的每一頁 { where, lines（去色碼）}
 *   bare      要核沒有逐行標記的那幾頁（時間線的框與列、兩位顧問那幾列、業界動態）{ where, lines }
 *   boxes     四位的框（加一格最長的附註）{ legend, entry, box }；rows 三種列 { entry, name, lines }；
 *   pair      兩位顧問同一季結束合作 { ids, rows }；tlPage 有總聲明的那一頁（原樣）；
 *   news      虹吸與 DEAN_LORE 每一則 { news, shown, plain }；pool、byMember、lore 是 siphonNewsAll 收到的
 */
const narrowOnce = new Map();
function narrowPages(cols) {
  if (!narrowOnce.has(cols)) narrowOnce.set(cols, drawNarrow(cols));
  return narrowOnce.get(cols);
}
async function drawNarrow(cols) {
  const grants = await grantEntries();
  const entries = await realEntries();
  const { siphon } = await siphonRuns();
  const sanjay = await sanjayEntry();
  const { pool, byMember, lore } = await siphonNewsAll();
  return atCols(cols, async () => {
    const got = { width: U.screenW, seen: [], bare: [], boxes: [], rows: [], pool, byMember, lore, news: [] };
    const both = (where, lines) => { got.seen.push({ where, lines }); got.bare.push({ where, lines }); };
    /* 彩虹框逐字上色，附註截短時 fit 補的色碼會被拆成字：拿最長的頭銜（Hassabis）當 Dean 那一格的附註量這一支 */
    const longNote = { legend: grants[0].legend, entry: { ...grants[0].entry, note: legendOf('hassabis').m.honor } };
    for (const { legend, entry } of [...grants, longNote]) {
      const box = tlEntryLines(entry).map(strip);
      both(legend.id, box);
      got.boxes.push({ legend, entry, box });
    }
    const loyalLin = () => ({ ...lin(), loyal: true, sinceCoverups: 0 });
    const loyalDean = () => ({ ...person('jdean'), sinceCoverups: 0 });
    const pages = { only: await departure([loyalDean()]), both: await departure([loyalLin(), loyalDean()]),
                    plain: await departure([loyalLin()]) };
    for (const [kind, page] of Object.entries(pages)) got.seen.push({ where: '離職頁 ' + kind, lines: page.lines });
    /* real 的列：Sanjay 的名字在附註，虹吸與結束合作的名字在字的開頭；都要整個看得到 */
    for (const [entry, name] of [[sanjay, 'Sanjay Ghemawat'], [siphon.entry, siphon.member.name],
      [pages.only.state.timeline.at(-1), 'Jeff Dean']]) {
      const lines = tlEntryLines(entry).map(strip);
      both(entry.text, lines);
      got.rows.push({ entry, name, lines });
    }
    /* Dean 與 Sanjay 同一季結束合作：時間線上每一位的名字都整個看得到 */
    const pair = await departure([loyalDean(), { ...await sanjayMember(), sinceCoverups: 0 }]);
    const pairRows = pair.state.timeline.filter((entry) => entry.real).flatMap((entry) => tlEntryLines(entry)).map(strip);
    both('兩位顧問結束合作', pairRows);
    got.pair = { ids: pair.state.lostStaff.map((member) => member.id), rows: pairRows };
    const state = await makeState();
    got.tlPage = tlPageLines(state, entries, 0, 1, entries.length);
    /* 標題尺那一行（第 2 行）在 44 欄本來就多一欄：從它下面那一行量起 */
    got.seen.push({ where: '時間線（有總聲明的一頁）', lines: got.tlPage.slice(2).map(strip) });
    state.staff = [lin(), person('jdean'), oko(), person('hassabis')];
    state.lostStaff = [{ ...person('hinton'), wentTo: 'Heliacal Dynamics' }, { ...ROSTER[1], wentTo: 'Aurelian' }];
    got.seen.push({ where: '名冊頁', lines: (await draw(() => rosterScreen(state))).map(strip) });
    state.staff = [lin(), oko()];
    got.seen.push({ where: '名冊頁（只有結束合作的顧問）', lines: (await draw(() => rosterScreen(state))).map(strip) });
    got.seen.push({ where: '結局那一段', lines: (await missedFor(['hinton', 'hassabis'])).map(strip) });
    /* 業界動態：帶 real 的那一則跟同一句的字串折得一模一樣，不超寬、不接標記 */
    for (const news of [...byMember.map((one) => one.news), ...lore]) {
      const shown = newsRows(news, U.screenW - 8);
      both('業界動態', shown.map(strip));
      got.news.push({ news, shown, plain: newsRows(String(news), U.screenW - 8) });
    }
    return got;
  });
}

describe('A11 真人的條目在窄欄畫得完整，虛構聲明只印在頁層', () => {
  for (const cols of [46, 98]) {
    test(`${cols - 2} 欄：時間線 real 的框與列、名冊頁、三種離職頁、結局那一段與業界動態不超寬，名字與那一句整個看得到`,
      async () => {
        const got = await narrowPages(cols);
        const longNote = got.boxes.at(-1);
        assert.equal(longNote.entry.kind, 'rainbow', '前提：量最長附註的那一格要是 Dean 的彩虹框，是 ' + longNote.entry.kind);
        for (const { legend, box } of got.boxes) {
          assert.ok(box.some((line) => line.includes(legend.advisorTl)), `${legend.id} 的框截了那一句`);
          assert.ok(!box.some((line) => line.includes('[0m')), `${legend.id} 的框裡有拆散的色碼：\n${box.join('\n')}`);
        }
        for (const { name, lines } of got.rows) {
          assert.ok(lines.some((line) => line.includes(name)), `列上的名字不完整：\n${lines.join('\n')}`);
        }
        assert.deepEqual(got.pair.ids, ['jdean', 'sanjay'], '前提：兩位顧問同一季結束合作的那一局，走的不是 Dean 與 Sanjay 兩位');
        for (const name of ['Jeff Dean', 'Sanjay Ghemawat']) {
          assert.ok(got.pair.rows.some((line) => line.includes(name)), `${name} 在時間線上看不完整：\n${got.pair.rows.join('\n')}`);
        }
        assert.deepEqual(got.byMember.map((one) => one.member.id), got.pool.map((member) => member.id), '名單上有人沒有走到虹吸那一則');
        assert.equal(got.lore.length, DEAN_LORE.length, 'DEAN_LORE 沒有每一句都走到');
        for (const { news, shown, plain } of got.news) {
          assert.equal(news.real, true, '業界動態那一則沒有帶 real：' + strip(news));
          assert.deepEqual(shown, plain, '業界動態那一則帶 real 折出來的行跟同一句的字串不一樣：' + strip(news));
        }
        const over = got.seen.flatMap(({ where, lines }) => lines.filter((line) => displayWidth(line) > got.width)
          .map((line) => where + '：' + displayWidth(line) + ' 欄：' + line));
        assert.equal(over.length, 0, report(`${cols - 2} 欄：真人那幾頁超過版面寬的行（哪一頁：幾欄：印了什麼）`, over));
      });

    test(`${cols - 2} 欄：時間線 real 的框與列、兩位顧問那幾列、業界動態沒有逐行的虛構標記，有總聲明的那一頁恰好一行`, async () => {
      const got = await narrowPages(cols);
      const marked = got.bare.flatMap(({ where, lines }) => lines.filter((line) => line.includes('虛構'))
        .map((line) => where + '：接了虛構標記：' + line));
      assert.equal(marked.length, 0, report(`${cols - 2} 欄：逐行接了虛構標記（哪一頁：哪裡不對：印了什麼）`, marked));
      assert.equal(countLine(got.tlPage), 1, `${cols - 2} 欄：有總聲明的時間線那一頁，聲明是 ${countLine(got.tlPage)} 行`);
    });

    test(`${cols - 2} 欄：季報的業界動態有 real 的新聞，第一則帶 real 的那一則前面恰好一行灰字聲明；沒有就沒有`, async () => {
      const { byMember, lore } = await siphonNewsAll();
      const plainNews = C.gray + '一則跟真人無關的業界動態，寫長一點，讓它在最窄的版面上折成兩行。' + C.reset;
      await atCols(cols, async () => {
        const first = strip(newsRows(plainNews, U.screenW - 8)[0]);
        const plainRows = newsRows(plainNews, U.screenW - 8).length;
        const realFirst = strip(newsRows(byMember.at(-1).news, U.screenW - 8)[0]);
        /* 真人那一則排第二：「業界動態」下一行是第一則（不是聲明），聲明緊接在第一則之後、帶 real 的那一則之前 */
        const real = await newsBlock([plainNews, byMember.at(-1).news, lore[0]]);
        assert.equal(strip(real.after[0]), first, '「業界動態」下一行不是第一則');
        assert.equal(real.after[plainRows], '   ' + C.gray + FICTION_LINE + C.reset, '第一則帶 real 的那一則前面不是灰字聲明');
        assert.equal(strip(real.after[plainRows + 1]), realFirst, '聲明之後不是帶 real 的那一則');
        assert.equal(countLine(real.lines), 1, `${cols - 2} 欄：真人那一則排第二，聲明不是恰好一行`);
        /* 真人那一則排第一：聲明就在「業界動態」下一行 */
        const lead = await newsBlock([byMember.at(-1).news, plainNews]);
        assert.equal(lead.after[0], '   ' + C.gray + FICTION_LINE + C.reset, '真人那一則排第一，「業界動態」下一行不是灰字聲明');
        assert.equal(countLine(lead.lines), 1, `${cols - 2} 欄：真人那一則排第一，聲明不是恰好一行`);
        for (const line of real.lines) assert.ok(displayWidth(strip(line)) <= U.screenW, `${cols - 2} 欄：季報有一行超過版面寬：` + strip(line));
        const plain = await newsBlock([plainNews]);
        assert.equal(strip(plain.after[0]), first, '沒有真人的那一季，「業界動態」下一行不是第一則');
        assert.equal(countLine(plain.lines), 0, '沒有真人的那一季也印了聲明');
      });
    });
  }

  test('整頁的白字每一頁照舊一行（抉擇頁與合作之後那一頁各一）、印的就是那一句；聲明逐字', async () => {
    assert.equal(FICTION_LINE, '本遊戲中現實人物的對白與情節均屬虛構', '虛構聲明那一句不是逐字的那一句');
    for (const legend of REAL_LEGENDS) {
      const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
      const { ask, result } = await choicePages(() => grantLegend(state, legend));
      for (const [page, lines] of [['抉擇頁', ask], ['合作之後', result]]) {
        assert.equal(lines.filter((line) => line.includes(C.Wht + FICTION_LINE + C.reset)).length, 1, legend.id + page + '：白字聲明不是恰好一行');
        assert.equal(countLine(lines), 1, legend.id + page + '：聲明不是恰好一行');
      }
    }
  });
});

describe('A12 回聲不念顧問', () => {
  test('rival_poach 與 badge_level3 只在最後離開的是研究員時念他的名字，是顧問或沒有人離開就不念', async () => {
    const poach = MINOR.find((one) => one.id === 'rival_poach');
    const badge = MINOR.find((one) => one.id === 'badge_level3');
    const bank = '「我剛進來的時候，這裡像大學。現在像銀行。」';
    const text = (event, state) => bodyOf(event.b, state, {}).join('\n');
    const state = await makeState();
    state.lostStaff = [lin(), person('jdean')];
    assert.ok(!text(poach, state).includes('Jeff Dean'), '最後一位是顧問：rival_poach 念了他：' + text(poach, state));
    assert.ok(!text(badge, state).includes('Jeff Dean'), '最後一位是顧問：badge_level3 念了他：' + text(badge, state));
    assert.ok(text(badge, state).includes(bank), '最後一位是顧問：badge_level3 沒有印沒有人離開那一段');
    state.lostStaff = [person('jdean'), lin()];
    assert.ok(text(poach, state).includes('林韻如，已成功。'), '最後一位是研究員：rival_poach 沒有照念：' + text(poach, state));
    assert.ok(text(badge, state).includes('「林韻如走的時候，卡是自己交回來的。」'), '最後一位是研究員：badge_level3 沒有照念：' + text(badge, state));
    assert.ok(!text(badge, state).includes(bank), '最後一位是研究員：badge_level3 還印沒有人離開那一段');
    state.lostStaff = [];
    assert.ok(text(badge, state).includes(bank), '沒有人離開過：badge_level3 沒有印沒有人離開那一段');
    assert.ok(!text(poach, state).includes('已成功'), '沒有人離開過：rival_poach 還念了已成功');
  });
});

/* 四位的起點最後一段：Hinton、Hassabis 留在抉擇頁 body 的最後，Jeff 與 Bengio 搬到合作之後那一頁 after 的最後 */
const BODY_END = Object.assign(Object.create(null), {
  jdean: '　現在我想自己去做一件。而你們已經先做了 —— 用一個不會回本的方式。」',
  hinton: '直接和你的對齊團隊坐在一起的時間，以及對部署決策的知情權。',
  bengio: '兩年後，其中四段文字出現在一部真正的法律裡。',
  hassabis: '他沒有問你們的估值，一次都沒有。',
});
/* 起點最後一段在哪一份：body（抉擇頁）或 after（合作之後那一頁） */
const END_IN = Object.assign(Object.create(null), { jdean: 'after', hinton: 'body', bengio: 'after', hassabis: 'body' });
/* 一位的顧問安排那一句：抉擇頁合作那一項的說明文字 */
const arrangementOf = (legend) => legend.take.tag;

describe('A13 顧問安排是合作那一項的說明文字', () => {
  test('四位真人合作那一項的說明文字是顧問安排那一句，一到兩句、寫到「顧問」', () => {
    for (const legend of REAL_LEGENDS) {
      const said = arrangementOf(legend);
      assert.equal(typeof said, 'string', `${legend.id}：合作那一項沒有說明文字`);
      const sentences = said.split('。').filter((part) => part.trim()).length;
      assert.ok(sentences >= 1 && sentences <= 2, `${legend.id}：顧問安排那一句是 ${sentences} 句`);
      assert.ok(said.includes('顧問'), `${legend.id}：那一句沒有寫到顧問`);
    }
  });

  test('顧問安排那一句不重複寫在抉擇頁與合作之後那一頁的內文裡', () => {
    for (const legend of REAL_LEGENDS) {
      const said = arrangementOf(legend);
      assert.equal(typeof said, 'string', `${legend.id}：合作那一項沒有說明文字`);
      assert.ok(!legend.body.includes(said) && !legend.after.includes(said), `${legend.id}：那一句還留在內文裡`);
    }
  });

  test('四位真人到來的故事，收尾那一段是抉擇頁或合作之後那一頁內文的最後一段', () => {
    for (const legend of REAL_LEGENDS) {
      const part = legend[END_IN[legend.id]];
      assert.equal(part.at(-1), BODY_END[legend.id], `${legend.id}：起點最後一段不是 ${END_IN[legend.id]} 的最後一個元素`);
    }
  });

  test('四位真人的內文與顧問安排那一句，都不寫加入、入職、到職、員工', () => {
    for (const legend of REAL_LEGENDS) {
      const said = arrangementOf(legend);
      const all = [...legend.body, ...legend.after, said].join('');
      for (const word of ['加入', '入職', '到職', '員工']) assert.ok(!all.includes(word), `${legend.id}：字裡有「${word}」`);
    }
  });

  for (const cols of [46, 98]) {
    test(`${cols - 2} 欄：四位真人的抉擇頁，合作那一項底下把顧問安排那一句印得完整、不超寬`, async () => {
      for (const legend of REAL_LEGENDS) {
        const said = arrangementOf(legend);
        assert.ok(said.length > 0, `${legend.id}：沒有顧問安排那一句`);
        const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
        /* 400 列：整頁畫在同一頁，中間不夾分頁的狀態列 */
        const got = await atCols(cols, async () => {
          const rowsOf = (texts) => texts.flatMap((text) => wrap(text, U.screenW - 6)).map((row) => '   ' + strip(row));
          return { ...(await choicePages(() => grantLegend(state, legend))),
                   end: rowsOf([BODY_END[legend.id]]).at(-1), width: U.screenW };
        }, 400);
        const ask = got.ask.map(strip);
        const at = ask.findLastIndex((line) => line.includes('❯') && /\b1\.\s/.test(line));
        const next = ask.findIndex((line, k) => k > at && /^\s*2\.\s/.test(line));
        assert.ok(at >= 0 && next > at, `${legend.id}：抉擇頁找不到游標停在合作那一項的選單：\n${ask.join('\n')}`);
        const rows = ask.slice(at + 1, next);
        assert.equal(rows.map((line) => line.trimStart()).join(''), said, `${legend.id}：合作那一項的說明文字不是那一句`);
        const wideRows = rows.filter((line) => displayWidth(line) > got.width);
        assert.equal(wideRows.length, 0, report(`${legend.id}：說明文字超寬`, wideRows));
      }
    });

    test(`${cols - 2} 欄：四位真人合作之後那一頁，不再印顧問安排那一句`, async () => {
      for (const legend of REAL_LEGENDS) {
        const said = arrangementOf(legend);
        assert.ok(said.length > 0, `${legend.id}：沒有顧問安排那一句`);
        const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
        /* 400 列：整頁畫在同一頁，中間不夾分頁的狀態列 */
        const got = await atCols(cols, async () => {
          const rowsOf = (texts) => texts.flatMap((text) => wrap(text, U.screenW - 6)).map((row) => '   ' + strip(row));
          return { ...(await choicePages(() => grantLegend(state, legend))),
                   end: rowsOf([BODY_END[legend.id]]).at(-1), width: U.screenW };
        }, 400);
        const result = got.result.map(strip);
        assert.ok(!squash(result.join('')).includes(squash(said)), `${legend.id}：合作之後那一頁印了那一句`);
      }
    });

    test(`${cols - 2} 欄：四位真人到來的故事收尾之後，緊接虛構聲明或第一行效果行，沒有夾字`, async () => {
      for (const legend of REAL_LEGENDS) {
        const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
        /* 400 列：整頁畫在同一頁，中間不夾分頁的狀態列 */
        const got = await atCols(cols, async () => {
          const rowsOf = (texts) => texts.flatMap((text) => wrap(text, U.screenW - 6)).map((row) => '   ' + strip(row));
          return { ...(await choicePages(() => grantLegend(state, legend))),
                   end: rowsOf([BODY_END[legend.id]]).at(-1), width: U.screenW };
        }, 400);
        const ask = got.ask.map(strip);
        const result = got.result.map(strip);
        const fxColor = '   ' + (legend.always ? C.Mag : C.Grn);
        const firstFx = got.result.findIndex((line) => line.startsWith(fxColor));
        assert.ok(firstFx > 0, `${legend.id}：合作之後那一頁沒有效果行`);
        const page = END_IN[legend.id] === 'after' ? result : ask;
        const endAt = page.lastIndexOf(got.end);
        assert.ok(endAt > 0, `${legend.id}：起點最後一段不在${END_IN[legend.id] === 'after' ? '合作之後那一頁' : '抉擇頁'}`);
        const nextRow = page.slice(endAt + 1).find((line) => line.trim());
        assert.equal(nextRow, END_IN[legend.id] === 'after' ? result[firstFx] : '   ' + FICTION_LINE,
          `${legend.id}：起點最後一段之後夾了字`);
      }
    });
  }
});
