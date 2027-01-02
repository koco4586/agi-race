import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FX_FIELDS, fixTerm, makeState } from '../helpers.mjs';

/*
 * 人物到來是一個抉擇，人物給的能力有上限。
 *
 * 十五位人物（LEGENDS 併好的 13 位、瑞德、Sanjay）到來那一頁先問收不收：第一項收／合作接原本的效果，
 * 第二項不收／婉拒什麼數字都不動、時間線記一筆、這一局不再來。人物一次給的能力落在下面那張表的範圍，
 * 名冊上的訓練乘數（m.cap）只有表上那六位有。
 *
 *   C1  一次給：每一位種子 1~200 各跑一次給能力的那一段（傳奇的 fx、dean_sanjay.fx、瑞德在抉擇頁按 1 的
 *       checkLegend），state.cap 的差落在表裡那一位的範圍；表外的差是 0
 *   C2  名冊 cap：進名冊那一筆的 cap 等於表上的值、表外的沒有 cap（真人五位都沒有）；效果行寫的
 *       「訓練效率 +N%」N 是 cap × 100 四捨五入，沒有 cap 的不寫訓練效率
 *   C3  抉擇：按 2 記下這一季、不進名冊、FX_FIELDS 一個不動、時間線多一筆「名字：第二項」（真人帶 real）、
 *       婉拒頁的內文是 declined；之後池子只放那一位不抽亂數、Jeff 再跑一季不來而且名額還是 2、瑞德不抽亂數。
 *       按 1 照舊入隊。抉擇頁沒有 after 的段落、結果頁有；抉擇頁與婉拒頁的標題是 choiceTitle（只有 bengio 帶）
 *       或原標題（開局的另一版是那一版的標題），結果頁是原標題
 *   C4  真人四位合作那一項的說明文字：46 與 98 欄游標停在第一項，選單底下那幾行接起來是 take.tag、每一行
 *       不超寬、字沒有粗體
 *
 * 這一檔不能 enableAuto()：要收畫面（AUTO 下 out() 是空操作），也要從外面在抉擇頁按數字鍵。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng, wrap } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { LEGENDS, checkOtherLegends, grantLegend, legendCap, legendReady } = await import('../../src/legends/legends.mjs');
const { DEAN_FOLLOWUPS, REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { REID, checkLegend, reidReady } = await import('../../src/storylines/reid.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');

T.setNoPause(true);

/* 一次給的範圍（state.cap 的差）；表外的人一次給是 0 */
const ONE_OFF = Object.assign(Object.create(null), {
  halvorsen: [1.8, 3], reid: [1.8, 3], jdean: [1.8, 3], hinton: [1.8, 3], sanjay: [1.8, 3],
  sokolov: [0.9, 1.5], kerr: [0.9, 1.5], voloshin: [0.9, 1.5], hassabis: [0.9, 1.5],
});
/* 名冊那一筆的 cap；表外的人名冊沒有 cap */
const ROSTER_CAP = Object.assign(Object.create(null), {
  sokolov: 0.08, kerr: 0.07, voloshin: 0.075, halvorsen: 0.19, asante: 0.18, reid: 0.20,
});
const SANJAY = DEAN_FOLLOWUPS.dean_sanjay;
const HZ = 'hangzhou';
const FIELDS = FX_FIELDS.map(([, key]) => key);
const MENU_TITLE = '你要怎麼做？';

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/*
 * 跑 fn；每一次它停在選單上（掛上 keypress 監聽的那一刻），收那一幀、按 key。數字鍵按下去選單先重畫一幀
 * 再返回，那一幀丟掉。回傳每一幀、最後一鍵之後畫的行（rest，原樣含色碼）與 fn 的回傳值。
 */
async function drive(fn, key) {
  const frames = [];
  let done = false;
  let error;
  let value;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).then((got) => { value = got; }).catch((err) => { error = err; })
    .finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      frames.push(T.capEnd(null));
      T.capBegin();
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    rest = T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames, rest, value };
}

/* fn 跑完之後的下一個亂數，跟同一顆種子不跑 fn 的下一個亂數比：抽過亂數就不同（停在選單上就按 2） */
async function drewRandom(fn) {
  seedRng(17);
  const plain = rand();
  seedRng(17);
  let next = plain;
  try {
    await drive(fn, '2');
    next = rand();
  } finally {
    unseedRng();
  }
  return next !== plain;
}

const fieldsOf = (state) => FIELDS.map((key) => state[key]);
const plainOf = (lines) => lines.map(strip);
/* 一段內文畫出來的那幾行（eventLines 的內文：三格縮排，寬 screenW - 6） */
const rowsOf = (para) => wrap(para, U.screenW - 6).map((row) => '   ' + row);
/* 一段內文的每一行都在 lines 裡 */
const hasPara = (lines, para) => rowsOf(para).every((row) => lines.includes(row));
/* 框裡的標題（金框「★  」、彩虹框「✦  … ✦」），一頁可能有幾個 */
function titlesOf(lines) {
  const got = [];
  for (const line of lines) {
    const hit = line.match(/^\s*║ [★✦] {2}(.*?)(?: {2}✦)? ║\s*$/);
    if (hit) got.push(hit[1]);
  }
  return got;
}

/* 每一位的抉擇資料：這一版的內文、after、標題與四個字的欄位 */
function pageOf(legend, origin) {
  const alt = legend.alt && legend.alt[origin];
  const page = alt || legend;
  return {
    body: page.body, after: page.after, title: page.title, choiceTitle: legend.choiceTitle || page.title,
    take: page.take || legend.take, pass: page.pass || legend.pass, declined: page.declined || legend.declined,
  };
}

/*
 * 每一位的條件都成立的中局：曙光揭露、園區蓋了也拒絕過、公開呼籲與事故報告都有、起飛了、
 * 兒童腫瘤那封信選了無償而且照片演在 turn 10、瑞德的條件成立。
 */
async function readyState(over = {}) {
  const state = await makeState({ cap: 72, money: 1e6, turn: 30, stage: 4, trust: 70, reg: 50, accord: 60,
    hardAppeals: 3, openReports: 5, incidents: 2, coverups: 0, sins: 0, goodMilestones: 10,
    stargate: true, stargateDeclined: true, takeoff: true, cancerGift: 2, cancerPhotoTurn: 10, ...over });
  state.dawn.revealed = true;
  return state;
}

/* 只放 who 一位的傳奇池跑 fn */
async function soloPool(who, fn) {
  const saved = LEGENDS.splice(0, LEGENDS.length, who);
  try { return await fn(); } finally { LEGENDS.splice(0, LEGENDS.length, ...saved); }
}

/* 從種子 from 起找一個瑞德的機率過了的種子：停在抉擇頁就按 key；回傳那一局 */
async function reidRun(key, from = 1) {
  for (let seed = from; seed < from + 300; seed++) {
    const state = await makeState({ cap: 30, openReports: 5, turn: 20 });
    assert.ok(reidReady(state), '瑞德的條件沒有成立，探針壞了');
    const before = { cap: state.cap, fields: fieldsOf(state), timeline: state.timeline.length };
    seedRng(seed);
    let got;
    try { got = await drive(() => checkLegend(state), key); } finally { unseedRng(); }
    if (got.frames.length) return { state, before, seed, ...got };
  }
  return assert.fail('瑞德三百個種子都沒有過機率');
}

describe('人物的能力：一次給與名冊 cap', () => {
  test('C1 一次給落在表裡那一位的範圍；表外的人差是 0', async () => {
    const off = [];
    const inRange = (id, diff) => {
      const range = ONE_OFF[id];
      if (!range) return Math.abs(diff) < 1e-9;
      return diff >= range[0] - 1e-9 && diff <= range[1] + 1e-9;
    };
    const runs = [...LEGENDS.map((legend) => [legend.id, legend.fx]), ['sanjay', SANJAY.fx]];
    for (const [id, fx] of runs) {
      for (let seed = 1; seed <= 200; seed++) {
        const state = await makeState({ cap: 40, money: 1e6 });
        const was = state.cap;
        seedRng(seed);
        try { fx(state, {}); } finally { unseedRng(); }
        if (!inRange(id, state.cap - was)) { off.push(id + ' 種子 ' + seed + '：' + (state.cap - was)); break; }
      }
    }
    let taken = 0;
    const reidOff = [];
    for (let seed = 1; seed <= 200; seed++) {
      const state = await makeState({ cap: 30, openReports: 5, turn: 20 });
      const was = state.cap;
      seedRng(seed);
      try { await drive(() => checkLegend(state), '1'); } finally { unseedRng(); }
      if (!state.reid) continue;
      taken++;
      if (!inRange('reid', state.cap - was)) reidOff.push('reid 種子 ' + seed + '：' + (state.cap - was));
    }
    off.push(...reidOff.slice(0, 1));
    assert.deepEqual(off, [], '一次給不在範圍裡：\n  ' + off.join('\n  '));
    assert.ok(taken >= 30, '瑞德 200 次只收下 ' + taken + ' 次，造的狀態不對');
  });

  test('C2 名冊那一筆的 cap 等於表上的值、表外的沒有；效果行的訓練效率等於 cap × 100，沒有 cap 的不寫', async () => {
    const offOf = (rows) => {
      const off = [];
      for (const [id, member, text] of rows) {
        assert.ok(member && member.id === id, id + '：找不到進名冊的那一筆');
        if (member.cap !== ROSTER_CAP[id]) off.push(id + ' 名冊 cap ' + member.cap + '，表上 ' + ROSTER_CAP[id]);
        const said = [...text.matchAll(/訓練效率 \+(\d+)%/g)].map((hit) => Number(hit[1]));
        if (member.cap === undefined && said.length) off.push(id + ' 沒有 cap 卻寫了訓練效率 +' + said.join('、'));
        for (const pct of said) {
          if (member.cap !== undefined && pct !== Math.round(member.cap * 100)) {
            off.push(id + ' 寫訓練效率 +' + pct + '%，名冊 cap ' + member.cap);
          }
        }
      }
      return off;
    };
    const sanjayState = await makeState();
    const sanjayText = strip(String(SANJAY.fx(sanjayState, {})));
    const rows = [];
    for (const legend of LEGENDS) {
      const state = await makeState({ cap: 40, money: 1e6 });
      seedRng(1);
      let fx;
      try { fx = legend.fx(state, {}); } finally { unseedRng(); }
      rows.push([legend.id, legend.m, (Array.isArray(fx) ? fx : [fx]).map((line) => strip(String(line))).join('\n')]);
    }
    rows.push(['sanjay', sanjayState.staff.at(-1), sanjayText]);
    assert.equal(rows.length, 14);
    const off = offOf(rows);
    assert.deepEqual(off, [], off.join('\n  '));
    /* 瑞德：在抉擇頁按 1，名冊那一筆與結果頁的效果行 */
    const reid = await reidRun('1');
    const reidOff = offOf([['reid', reid.state.staff.find((member) => member.id === 'reid'), plainOf(reid.rest).join('\n')]]);
    assert.deepEqual(reidOff, [], reidOff.join('\n  '));
  });
});

/* 傳奇的每一版：13 位與開源那一格的兩個另一版 */
const versions = () => [...LEGENDS.map((legend) => [legend, 'garage']),
  ...LEGENDS.filter((legend) => legend.alt && legend.alt[HZ]).map((legend) => [legend, HZ])];

/* C3 的傳奇那一半：每一版各按 2 與按 1 一次 */
async function legendChoices() {
  assert.equal(versions().length, 15);
  for (const [legend, origin] of versions()) {
    const who = pageOf(legend, origin);
    const where = legend.id + (origin === HZ ? '（開源那一格）' : '');
    /* 按 2 */
    const state = await readyState({ origin });
    if (!legend.always) assert.ok(legendReady(state, legend), where + '：條件沒有成立，池子那一條量不到');
    const fields = fieldsOf(state);
    const tlCount = state.timeline.length;
    const pass = await drive(() => grantLegend(state, legend), '2');
    assert.equal(pass.frames.length, 1, where + '：沒有停在抉擇頁');
    const ask = plainOf(pass.frames[0]);
    const passed = plainOf(pass.rest);
    assert.ok(ask.some((line) => line.trim() === MENU_TITLE), where + '：抉擇頁沒有選單標題');
    assert.equal(state.legendMet[legend.id], state.turn, where + '：legendMet 沒有記這一季');
    assert.ok(!state.legends[legend.id], where + '：婉拒了還在 state.legends');
    assert.ok(!state.staff.some((member) => member.id === legend.m.id), where + '：婉拒了還進名冊');
    assert.deepEqual(fieldsOf(state), fields, where + '：婉拒動了數字');
    assert.equal(state.timeline.length, tlCount + 1, where + '：時間線不是多一筆');
    const entry = state.timeline.at(-1);
    assert.equal(entry.text, legend.m.name + '：' + who.pass.label, where);
    assert.equal(entry.note, '', where);
    assert.equal(entry.real, legend.real ? true : undefined, where + '：時間線那一筆的 real');
    for (const para of who.declined) assert.ok(hasPara(passed, para), where + '：婉拒頁沒有「' + para + '」');
    for (const para of [...who.body, ...who.after].filter(Boolean)) {
      assert.ok(!hasPara(passed, para), where + '：婉拒頁有內文「' + para + '」');
    }
    assert.deepEqual([...new Set(titlesOf(ask))], [who.choiceTitle], where + '：抉擇頁的標題');
    assert.deepEqual([...new Set(titlesOf(passed))], [who.choiceTitle], where + '：婉拒頁的標題');
    /* 之後同一個狀態：這一局不再來 */
    if (legend.always) {
      state.turn += 1;
      assert.ok(legend.cond(state), where + '：條件沒有成立，再跑一季量不到');
      await soloPool(legend, () => drive(() => checkOtherLegends(state), '2'));
      assert.ok(!state.legends[legend.id] && !state.staff.some((member) => member.id === legend.m.id),
        where + '：婉拒之後下一季又來了');
      assert.equal(legendCap(state), 2, where + '：婉拒之後名額不是 2');
    } else {
      const drew = await soloPool(legend, () => drewRandom(() => checkOtherLegends(state)));
      assert.equal(drew, false, where + '：婉拒之後池子還放著他');
    }
    /* 按 1 */
    const taker = await readyState({ origin });
    const take = await drive(() => grantLegend(taker, legend), '1');
    assert.equal(take.frames.length, 1, where + '：沒有停在抉擇頁');
    assert.equal(taker.legends[legend.id], true, where + '：收下了不在 state.legends');
    assert.ok(taker.staff.some((member) => member.id === legend.m.id), where + '：收下了不在名冊');
    assert.equal(taker.legendMet[legend.id], taker.turn, where + '：收下也要記 legendMet');
    const asked = plainOf(take.frames[0]);
    const result = plainOf(take.rest);
    for (const para of who.after.filter(Boolean)) {
      assert.ok(!hasPara(asked, para), where + '：抉擇頁有 after 的「' + para + '」');
      assert.ok(hasPara(result, para), where + '：結果頁沒有 after 的「' + para + '」');
    }
    for (const para of who.body.filter(Boolean)) assert.ok(hasPara(asked, para), where + '：抉擇頁少了「' + para + '」');
    assert.deepEqual([...new Set(titlesOf(asked))], [who.choiceTitle], where + '：抉擇頁的標題');
    assert.deepEqual([...new Set(titlesOf(result))], [who.title], where + '：結果頁的標題');
  }
}

/* C3 的瑞德那一半：按 2 之後再跑 checkLegend 不抽亂數；按 1 照舊 */
async function reidChoices() {
  const reid = await reidRun('2');
  const { state } = reid;
  const passed = plainOf(reid.rest);
  assert.equal(state.legendMet.reid, state.turn, '瑞德：legendMet 沒有記這一季');
  assert.ok(!state.reid && !state.staff.some((member) => member.id === 'reid'), '瑞德：婉拒了還入隊');
  assert.deepEqual(fieldsOf(state), reid.before.fields, '瑞德：婉拒動了數字');
  assert.equal(state.timeline.length, reid.before.timeline + 1);
  assert.equal(state.timeline.at(-1).text, REID.name + '：' + REID.pass.label);
  assert.equal(state.timeline.at(-1).real, undefined);
  for (const para of REID.declined) assert.ok(hasPara(passed, para), '瑞德：婉拒頁沒有「' + para + '」');
  assert.deepEqual([...new Set(titlesOf(passed))], [REID.title]);
  assert.ok(reidReady(state), '瑞德的條件沒有成立，再跑一次量不到');
  assert.equal(await drewRandom(() => checkLegend(state)), false, '瑞德婉拒之後還在抽機率');
  const took = await reidRun('1');
  assert.ok(took.state.reid && took.state.staff.some((member) => member.id === 'reid'), '瑞德：收下了沒有入隊');
  const asked = plainOf(took.frames[0]);
  const result = plainOf(took.rest);
  for (const para of REID.after.filter(Boolean)) {
    assert.ok(!hasPara(asked, para), '瑞德：抉擇頁有 after 的「' + para + '」');
    assert.ok(hasPara(result, para), '瑞德：結果頁沒有 after 的「' + para + '」');
  }
  assert.deepEqual([...new Set(titlesOf(asked))], [REID.title]);
  assert.deepEqual([...new Set(titlesOf(result))], [REID.title]);
}

/* C3 的 Sanjay 那一半：runPending 演到他那一筆，按 2 與按 1 各一次 */
async function sanjayChoices() {
  for (const key of ['2', '1']) {
    const sanjay = await makeState({ cap: 60, money: 1e6 });
    sanjay.pending = [{ at: sanjay.turn, id: 'dean_sanjay', data: {} }];
    const fields = fieldsOf(sanjay);
    const tlCount = sanjay.timeline.length;
    const got = await drive(() => runPending(sanjay), key);
    assert.equal(got.frames.length, 1, 'Sanjay：沒有停在抉擇頁');
    assert.equal(sanjay.legendMet.sanjay, sanjay.turn, 'Sanjay：legendMet 沒有記這一季');
    const page = plainOf(got.rest);
    const ask = plainOf(got.frames[0]);
    assert.deepEqual([...new Set(titlesOf(ask))], [SANJAY.t]);
    assert.deepEqual([...new Set(titlesOf(page))], [SANJAY.t]);
    for (const para of SANJAY.after.filter(Boolean)) assert.ok(!hasPara(ask, para), 'Sanjay：抉擇頁有 after 的「' + para + '」');
    if (key === '1') {
      assert.ok(sanjay.staff.some((member) => member.id === 'sanjay'), 'Sanjay：合作了不在名冊');
      for (const para of SANJAY.after.filter(Boolean)) assert.ok(hasPara(page, para), 'Sanjay：結果頁沒有「' + para + '」');
      continue;
    }
    assert.ok(!sanjay.staff.some((member) => member.id === 'sanjay'), 'Sanjay：婉拒了還進名冊');
    assert.deepEqual(fieldsOf(sanjay), fields, 'Sanjay：婉拒動了數字');
    assert.equal(sanjay.timeline.length, tlCount + 1);
    assert.equal(sanjay.timeline.at(-1).text, 'Sanjay Ghemawat：' + SANJAY.pass.label);
    assert.equal(sanjay.timeline.at(-1).kind, 'chain');
    assert.equal(sanjay.timeline.at(-1).real, true);
    for (const para of SANJAY.declined) assert.ok(hasPara(page, para), 'Sanjay：婉拒頁沒有「' + para + '」');
  }
}

describe('人物到來是一個抉擇', () => {
  test('C3 每一位人物（傳奇、瑞德、Sanjay）到來先問收不收：婉拒不入隊、數字不動、記下這一季與一筆時間線，收下就入隊', async () => {
    await legendChoices();
    await reidChoices();
    await sanjayChoices();
  });

  test('C4 真人四位合作那一項的說明文字：46 與 98 欄整句看得到、每一行不超寬、字沒有粗體', async () => {
    for (const cols of [46, 98]) {
      fixTerm(cols, 44);
      U.syncW();
      try {
        for (const legend of REAL_LEGENDS) {
          const where = legend.id + ' @' + cols;
          const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2 });
          const got = await drive(() => grantLegend(state, legend), '2');
          assert.equal(got.frames.length, 1, where + '：沒有停在抉擇頁');
          const frame = got.frames[0];
          const plain = plainOf(frame);
          const at = plain.findLastIndex((line) => line.includes('❯') && /\b1\.\s/.test(line));
          const next = plain.findIndex((line, k) => k > at && /^\s*2\.\s/.test(line));
          assert.ok(at >= 0 && next > at, where + '：找不到游標停在第一項的選單');
          const rows = frame.slice(at + 1, next);
          const said = rows.map(strip).map((line) => line.trimStart()).join('');
          assert.equal(said, legend.take.tag, where + '：說明文字接起來不是整句');
          for (const line of rows) assert.ok(displayWidth(strip(line)) <= U.screenW, where + '：超寬 ' + strip(line));
          const bold = rows.filter((line) => strip(line).trim() && line.includes(C.bold));
          assert.deepEqual(bold.map(strip), [], where + '：說明文字有粗體');
        }
      } finally {
        fixTerm(100, 44);
        U.syncW();
      }
    }
  });
});
