import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 同一頁不重寫同一件事；寫到那一級的字不比等級表寫得更滿。
 *
 *   S1  世界反應頁（opinion.mjs 的 levelBody，checkLevelUp 與 --audit 都走它）L1～L9 怕與盼兩版都不印等級表那一句
 *       （LEVELS[lvl].d），第一行照舊是那一級的名字。L3、L5、L8 那三頁，等級表那一句跟反應寫同一件事用的詞（SAME），
 *       整頁（標題＋內文）最多出現一次。
 *   寫到起飛的那幾頁：等級表 L7 寫「速率開始不由你決定」，起飛頁寫的是到能力 90 才完全。
 *   S2  儀表板（迴圈閉合的局，recap 與 header）、起飛頁（自己的模型先過線）、L7 世界反應（標題＋兩版內文）
 *       不寫成長率已經或完全不由你決定（起飛頁寫「到 90 的時候」那一句是以後的事，除外）、不寫曲線垂直
 *   S2b 起飛頁讀 diff 的恰好一句，不寫沒有人讀（同一頁寫了審的人是抽樣在審）
 *   S2c 發表會（名副其實的那一局）：站上台那一項的選項名用「」寫出講稿標題裡的那個詞，時間線寫同一個詞
 *   S3  金框的時間線跟那一頁寫同一件事用同一個名字：每一則金框整支演一次（checkHistorics，帶 decide 的按第一項），
 *       時間線那一筆的第一句等於那一頁的標題；要另寫一句的帶 tlOwn，那一句就是 tl 的第一句，而且至少一個詞
 *       （相連的兩個漢字）出現在標題或內文裡。tl 的形狀跟著：帶 tlOwn 的兩句、其餘只剩第二句那一句。
 *       結局頁「這一局沒有發生」的金框不列里程碑雙胞胎（tenDays 對地球、ignition 對火星）已經演過好的那一版的那一則；
 *       演的是壞的那一版照列。
 *   S4  那份 40PB 的稽核：稽核結果頁、集體訴訟、布魯塞爾、創作者訴訟四頁印的頁數、幾成與子集數都出自 AUDIT_40PB
 *       （core/tables.mjs），結論與來歷各自一個元素
 *   S4b 共管進「批准程序」那一階的進場頁不寫批准案過了，「花了幾季」那一句印的季數等於造的局進查核附件那一階到這一季的
 *       季數（隔一季、隔四季）
 *   S4c 共管 75 以上領先太多的停滯印批准程序那一階 fail 池的一句、不印 STALL_LEAD（60 那一階照印領先那一句）
 *   S4d 共管簽成之後、聯合稽核那一頁（pactAudit）演過之前，季末新聞抽不到無預警視察那一則、簽後事件池（pactEvent）
 *       抽不到第四座設施那一則（pactTheirSite）；演過之後兩樣都抽得到。同一句規矩在兩處程式，紅的時候印出是哪一處
 *
 * 字不寫死在這裡：比的是等級表、講稿、金框自己的標題、共管那一階的池子與 AUDIT_40PB。
 * 這一檔不呼叫 enableAuto()：起飛頁、發表會、共管進場頁與帶 decide 的金框從外面按鍵、收畫面
 * （做法照 origin-words.test.mjs 的 H14）。
 */

fixTerm(100, 80);
const U = await import('../../src/core/util.mjs');
const { seedRng, strip, syncW, unseedRng } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);

const { LEVELS } = await import('../../src/core/levels.mjs');
const { LEVEL_REACTIONS, levelBody } = await import('../../src/opinion.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { recapLines } = await import('../../src/derive.mjs');
const { TAKEOFF, checkTakeoff } = await import('../../src/storylines/takeoff.mjs');
const { ORACLE, oracleEvent } = await import('../../src/storylines/oracle.mjs');
/* registry 已經把 historics-2 的十二則併進 HISTORICS */
const { HISTORICS, checkHistorics } = await import('../../src/historics/historics-1.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { missedLines } = await import('../../src/missed.mjs');
const { ACCORD_PHASES, AUDIT_40PB } = await import('../../src/core/tables.mjs');
const { ACTION_ACCORD, PACT_EVENTS, accordStageEvent, pactEvent, pactTick } = await import('../../src/storylines/accord.mjs');
const { GIFT_FOLLOWUPS } = await import('../../src/storylines/fate.mjs');
const { CHAINS } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA2 } = await import('../../src/events/event-pack-2.mjs');
const { bodyOf } = await import('../../src/screens.mjs');

/* 跑 run()，每一次停在選單上就按 key，收畫面（去色碼） */
async function pages(run, key) {
  T.capBegin();
  let done = false;
  const going = Promise.resolve().then(run).then(() => { done = true; });
  for (let n = 0; n < 300 && !done; n++) {
    await new Promise((ok) => setTimeout(ok, 1));
    if (!done) process.stdin.emit('keypress', key, { name: key });
  }
  await going;
  process.stdin.removeAllListeners('keypress');
  return T.capEnd(null).map(strip);
}

/* 一頁的字接成一串再照句號切：折行把一句切在兩行的時候，句子還是完整的 */
const sentencesOf = (lines) => lines.map((line) => strip(String(line)).trim()).join('').split(/[。！？]/).filter(Boolean);

/* 寫成長率「已經」或「完全」不由你決定 */
const NOW_ALL = /(已經|完全)\s*(不由你|不是你|不再是你)/;
const STEEP = /垂直/;

/*
 * 那三頁裡，等級表那一句跟反應寫同一件事用的詞（L3 的說明與 hope 第一句、L5 的說明與標題和 hope 第一句、
 * L8 的說明「幾十年…壓進幾個月」與 hope 第一句「三十年份…十八個月內」）。「科學」不算：等級名自己就叫科學引擎
 */
const SAME = { 3: ['開軟體', '跑程式', '交出成品'], 5: ['幾千個分身', '時間跨度', '以週計算'], 8: ['十年', '個月'] };
const countOf = (text, word) => text.split(word).length - 1;

test('S1 世界反應頁九級都不印等級表那一句；L3、L5、L8 那三頁同一件事只印一次', async () => {
  const bad = [];
  const state = await makeState({ cap: 40 });
  for (let lvl = 1; lvl <= 9; lvl++) {
    for (const scared of [true, false]) {
      const where = 'L' + lvl + (scared ? ' 怕' : ' 盼');
      const body = levelBody(state, lvl, scared).map((line) => strip(String(line)));
      if (!body[0] || !body[0].includes(LEVELS[lvl].n)) bad.push(where + '：第一行不是那一級的名字：' + body[0]);
      if (body.some((line) => line.includes(LEVELS[lvl].d))) bad.push(where + '：印了等級表那一句：' + LEVELS[lvl].d);
      if (!SAME[lvl]) continue;
      const page = [LEVEL_REACTIONS[lvl].t, ...body].join('\n');
      for (const word of SAME[lvl]) {
        if (countOf(page, word) > 1) bad.push(where + '：「' + word + '」這一頁寫了 ' + countOf(page, word) + ' 次');
      }
    }
  }
  assert.equal(bad.length, 0, report('世界反應頁不照規矩的（哪一級哪一版、哪一樣）', bad));
});

/* 收一頁每一句：寫成長率已經或完全不由你、寫曲線垂直的，記進 bad（except 為真的那一句除外） */
function claimsInto(bad, where, lines, except) {
  for (const one of sentencesOf(lines)) {
    if (except && except(one)) continue;
    if (NOW_ALL.test(one)) bad.push(where + '：寫成長率已經或完全不由你：' + one);
    if (STEEP.test(one)) bad.push(where + '：寫曲線垂直：' + one);
  }
}

/* 起飛頁：自己的模型先過 TAKEOFF，對手與曙光計畫都遠在後面；收那一頁（去色碼） */
async function takeoffPage() {
  const up = await makeState({ cap: TAKEOFF + 2, takeoffSeen: false });
  for (const rival of up.rivals) rival.cap = 5;
  up.dawn.cap = 5;
  return pages(() => checkTakeoff(up), 'return');
}

test('S2 寫到起飛的儀表板、起飛頁與 L7 世界反應，不比等級表寫得更滿', async () => {
  const bad = [];

  /* 儀表板：自己的模型在 L7、起飛已經開始（loopClosed） */
  const dash = await makeState({ cap: 75, takeoff: true, takeoffHeat: 0.2 });
  const recap = recapLines(dash).map((line) => strip(line));
  const brings = recap.find((line) => line.trim().startsWith('這帶來'));
  if (!brings || !brings.includes('⚡')) bad.push('儀表板：迴圈閉合的局沒有畫到「這帶來 ⚡」那一行：' + brings);
  claimsInto(bad, '儀表板 recap', recap);
  claimsInto(bad, '儀表板 header', header(dash).map((line) => strip(line)));

  /* 起飛頁：寫「到 90 的時候」那一句是以後的事，除外 */
  const later = '到 ' + (TAKEOFF + 20);
  claimsInto(bad, '起飛頁', await takeoffPage(), (one) => one.includes(later));

  /* L7 世界反應：標題＋怕與盼兩版 */
  const st = await makeState({ cap: 75 });
  for (const scared of [true, false]) {
    claimsInto(bad, 'L7 世界反應' + (scared ? '（怕）' : '（盼）'), [LEVEL_REACTIONS[7].t, ...levelBody(st, 7, scared)]);
  }
  assert.equal(bad.length, 0, report('寫到起飛的頁寫得比等級表滿（哪一頁、寫了什麼）', bad));
});

test('S2b 起飛頁寫到 diff 的恰好一句，那一句不寫沒有人讀', async () => {
  const bad = [];
  const said = sentencesOf(await takeoffPage());
  const diff = said.filter((one) => one.includes('diff'));
  if (diff.length !== 1) bad.push('起飛頁：讀 diff 那一句不是恰好一句：' + diff.join(' / '));
  if (diff.some((one) => one.includes('沒有人'))) bad.push('起飛頁：寫 diff 的那一句寫了「沒有人」，同一頁卻寫審的人是抽樣在審：' + diff[0]);
  assert.equal(bad.length, 0, report('起飛頁寫 diff 那一句跟同一頁寫的不一致', bad));
});

test('S2c 發表會：選項名用「」寫出的那個詞在講稿標題裡，時間線寫同一個詞', async () => {
  const bad = [];
  /* 名副其實的那一局：按 1 站上台 */
  const launch = await makeState({ cap: 85, compute: 120, money: 5e8, turn: 34, align: 85 * 0.86, debt: 20, incidents: 1 });
  for (const rival of launch.rivals) rival.cap = 5;
  launch.dawn.cap = 5;
  launch.log = [];
  const shown = await pages(() => oracleEvent(launch), '1');
  const brief = shown.findIndex((line) => line.includes('講稿'));
  const headline = brief >= 0 ? shown[brief + 1] || '' : '';
  const label = shown.find((line) => line.includes('站上台')) || '';
  const quoted = /「(.+?)」/.exec(label);
  if (!headline.includes('最聰明')) bad.push('發表會：沒有畫到講稿標題那一行（不是名副其實的那一局？）：' + headline);
  if (!quoted) bad.push('發表會：站上台那一項沒有用「」寫出是哪兩個字：' + label);
  else if (!headline.includes(quoted[1])) bad.push('發表會：選項名寫的「' + quoted[1] + '」不在講稿標題裡：' + headline);
  const entry = launch.timeline.find((one) => one.kind === 'historic' && one.text.startsWith(ORACLE + ' 發表'));
  if (!entry) bad.push('發表會：時間線沒有名副其實那一筆');
  else if (quoted && !entry.text.includes(quoted[1])) bad.push('發表會：時間線沒有寫同一個詞：' + entry.text);
  assert.equal(bad.length, 0, report('發表會的選項名、講稿標題與時間線寫的不是同一個詞', bad));
});

/* 一句話裡相連的兩個漢字（S3 的「詞」）；U+4E00～U+9FFF */
const isHan = (ch) => ch >= '一' && ch <= '鿿';
function wordsOf(text) {
  const out = [];
  const chars = [...text];
  for (let i = 0; i + 1 < chars.length; i++) if (isHan(chars[i]) && isHan(chars[i + 1])) out.push(chars[i] + chars[i + 1]);
  return out;
}

/* 那一則金框演得出來的局：數值都在中段以上、名單上只有它；條件與機率在跑的時候換成一定成立（照 decide-events.test.mjs 的 play） */
async function framed(h) {
  const state = await makeState({ cap: 95, compute: 200, align: 90, money: 1e6, trust: 70, mood: 50, board: 50, reg: 50,
    accord: 50, stage: 4, turn: 30, incidents: 0 });
  state.seen.histRoster = '|' + h.id + '|';
  const at = HISTORICS.indexOf(h);
  HISTORICS[at] = { ...h, cond: () => true, p: 1 };
  seedRng(7);
  try { await pages(() => checkHistorics(state), '1'); } finally { unseedRng(); HISTORICS[at] = h; }
  return state;
}

test('S3 金框的時間線第一句是那一頁的標題，帶 tlOwn 的是它自己寫的那一句', async () => {
  const bad = [];
  for (const h of [...HISTORICS]) {
    const state = await framed(h);
    const entry = state.timeline.filter((one) => one.kind === 'historic').at(-1);
    if (!entry) { bad.push(h.id + '：時間線沒有那一筆'); continue; }
    const tl = h.tl || [];
    if (!h.tlOwn) {
      if (entry.text !== h.title) bad.push(h.id + '：時間線第一句不是標題：「' + entry.text + '」，標題是「' + h.title + '」');
      continue;
    }
    if (entry.text !== tl[0]) bad.push(h.id + '：帶 tlOwn，時間線第一句不是 tl 的第一句：「' + entry.text + '」');
  }
  assert.equal(bad.length, 0, report('金框的時間線第一句要等於標題；要另寫一句就帶 tlOwn，而且那一句的詞要在標題或內文裡', bad));
});

test('S3 帶 tlOwn 的金框，tl 寫兩句，其餘的只寫一句', () => {
  const bad = [];
  for (const h of [...HISTORICS]) {
    const tl = h.tl || [];
    if (tl.length !== (h.tlOwn ? 2 : 1)) bad.push(h.id + '：tl 的句數不對（帶 tlOwn 兩句，其餘只剩第二句那一句）：' + tl.length + ' 句');
  }
  assert.equal(bad.length, 0, report('金框的時間線第一句要等於標題；要另寫一句就帶 tlOwn，而且那一句的詞要在標題或內文裡', bad));
});

test('S3 帶 tlOwn 的金框，自己寫的那一句至少有一個詞在標題或內文裡', async () => {
  const bad = [];
  for (const h of [...HISTORICS]) {
    if (!h.tlOwn) continue;
    const state = await framed(h);
    const tl = h.tl || [];
    const body = typeof h.body === 'function' ? h.body(state) : h.body;
    const page = [h.title, ...body].map((line) => strip(String(line))).join('');
    if (!wordsOf(tl[0]).some((word) => page.includes(word))) {
      bad.push(h.id + '：tlOwn 那一句沒有一個詞出現在標題或內文裡：「' + tl[0] + '」');
    }
  }
  assert.equal(bad.length, 0, report('金框的時間線第一句要等於標題；要另寫一句就帶 tlOwn，而且那一句的詞要在標題或內文裡', bad));
});

test('S3 結局頁「沒有發生」的金框，雙胞胎里程碑演過好的那一版就不列，演壞的照列', async () => {
  const bad = [];
  /* 結局頁：其餘金框都演過、只剩那一則；雙胞胎里程碑演過好的那一版（時間線 milestone 那一筆）就不列，壞的那一版照列 */
  for (const [id, key] of [['tenDays', 'earth'], ['ignition', 'mars']]) {
    const h = HISTORICS.find((one) => one.id === id);
    const m = MILESTONES.find((one) => one.key === key);
    for (const good of [true, false]) {
      const end = await makeState({ turn: 40 });
      for (const one of HISTORICS) if (one !== h) end.seen[one.id] = true;
      end.milestones[key] = true;
      end.timeline.push({ y: 2035, q: 1, kind: good ? 'milestone' : 'dark', text: good ? m.good.title : m.bad.title, note: '' });
      seedRng(7);
      let shown;
      try { shown = missedLines(end).map((line) => strip(line)).join(' '); } finally { unseedRng(); }
      if (shown.includes(h.title) === good) {
        bad.push('結局頁：' + key + ' 演的是' + (good ? '好' : '壞') + '的那一版，' + id + (good ? '還列在「沒有發生」裡' : '卻沒有列'));
      }
    }
  }
  assert.equal(bad.length, 0, report('金框的時間線第一句要等於標題；要另寫一句就帶 tlOwn，而且那一句的詞要在標題或內文裡', bad));
});

/* 一段字裡「N頁」「N成」「N個子集」那幾個數（中文數字），S4 拿來比那份稽核 */
const AUDIT_NUMS = [/([〇一二兩三四五六七八九十百]+)頁/g, /([〇一二兩三四五六七八九十]+)成/g, /([〇一二三四五六七八九十]+)個子集/g];
const auditNums = (text) => AUDIT_NUMS.flatMap((re) => [...text.matchAll(re)].map((m) => m[0]));

test('S4 那份 40PB 的稽核：四頁印的頁數、幾成與子集數都出自 AUDIT_40PB', async () => {
  const bad = [];
  /* 選了稽核的局，四頁印的頁數、幾成與子集數都出自 AUDIT_40PB；結論與來歷各自一個元素，頁數接在前一句後面 */
  const audited = await makeState();
  audited.chose = { gift_dataset: 1 };
  const result = GIFT_FOLLOWUPS.gift_dataset_audit;
  const lawsuit = CHAINS.find((one) => one.id === 'lawsuit');
  const brussels = MINOR_EXTRA2.find((one) => one.id === 'eu_conformity');
  const artists = MINOR_EXTRA2.find((one) => one.id === 'artist_suit');
  if (!AUDIT_40PB) bad.push('core/tables.mjs 沒有 AUDIT_40PB（那份稽核的頁數、結論、來歷）');
  const audit = AUDIT_40PB || {};
  const said = Object.values(audit).join('');
  for (const [where, title, body, need] of [
    ['稽核結果頁', result.t, bodyOf(result.b, audited, {}), ['verdict']],
    ['集體訴訟', '', bodyOf(lawsuit.b, audited, {}), ['origin', 'pages']],
    ['布魯塞爾', brussels.t, bodyOf(brussels.b, audited, {}), ['pages', 'verdict']],
    ['創作者訴訟', artists.t, bodyOf(artists.b, audited, {}), ['origin']],
  ]) {
    const rows = body.map((line) => strip(String(line)));
    for (const field of need) {
      const hit = !audit[field] ? false : field === 'pages' ? rows.some((row) => row !== audit.pages && row.endsWith(audit.pages))
        : rows.includes(audit[field]);
      if (!hit) bad.push(where + '：沒有印 AUDIT_40PB.' + field + (field === 'pages' ? '（接在前一句後面）' : '（自己一個元素）'));
    }
    for (const num of auditNums([title, ...rows].join(''))) if (!said.includes(num)) bad.push(where + '：「' + num + '」不是那份稽核的數');
  }
  assert.equal(bad.length, 0, report('那份 40PB 的稽核：四頁讀的不是同一份', bad));
});

/* 進「批准程序」那一階的進場頁：先在第 10 季演查核附件那一階，gap 季之後演批准程序那一階，收那一頁（去色碼、接成一串） */
async function ratifyPage(gap) {
  const state = await makeState({ accord: 50, turn: 10 });
  state.dawn.revealed = true;
  state.seen.accSt25 = true;
  await pages(() => accordStageEvent(state), 'return');
  state.accord = 75;
  state.turn += gap;
  return (await pages(() => accordStageEvent(state), 'return')).map((line) => line.trim()).join('');
}

test('S4b 共管批准程序的進場頁不寫批准案過了，花了幾季照造的局印', async () => {
  const bad = [];
  /* 隔一季、隔四季 */
  for (const [gap, word] of [[1, '一'], [4, '四']]) {
    const page = await ratifyPage(gap);
    if (!page.includes('談成不算數')) { bad.push('進場頁：隔 ' + gap + ' 季沒有演到批准程序那一頁'); continue; }
    if (/批准案(已經)?(過了|通過)/.test(page)) bad.push('進場頁：寫批准案已經過了');
    if (!page.includes('花了' + word + '季才寫出來')) bad.push('進場頁：隔 ' + gap + ' 季，「花了幾季」那一句不是' + word + '季');
  }
  assert.equal(bad.length, 0, report('批准程序的進場頁寫的跟造的局對不上', bad));
});

/* 推共管停滯那一季的第二行（灰字那一句）：領先曙光計畫太多（勢均力敵那一項是 0），換種子直到推不動 */
async function stallLine(accord) {
  for (let seed = 1; seed <= 200; seed++) {
    const state = await makeState({ accord, cap: 80, money: 1e6, trust: 0, reg: 0, stage: 0, turn: 30 + seed });
    state.dawn.revealed = true;
    state.dawn.cap = 20;
    state.log = [];
    seedRng(seed);
    try { await ACTION_ACCORD.run(state); } finally { unseedRng(); }
    const rows = state.log.map((line) => strip(line).trim());
    if (rows[0] && rows[0].includes('停滯')) return rows[1];
  }
  return null;
}

test('S4c 共管 75 以上領先太多的停滯印批准程序那一階的句，60 照印領先那一句', async () => {
  const bad = [];
  /* 75 以上印批准程序那一階 fail 池的一句；60 照印領先那一句（不在任何一階的 fail 池裡） */
  const ratify = ACCORD_PHASES.find((one) => one.n === '批准程序');
  const fails = ACCORD_PHASES.flatMap((one) => one.fail);
  const high = await stallLine(80);
  const mid = await stallLine(60);
  if (!high || !mid) bad.push('停滯：兩百顆種子都推得動（探針沒有走到停滯那一支）');
  else {
    if (!ratify.fail.includes(high)) bad.push('停滯（共管 80、領先太多）：印的不是批准程序那一階 fail 池的一句：' + high);
    if (fails.includes(mid)) bad.push('停滯（共管 60、領先太多）：探針沒有走到領先那一句：' + mid);
  }
  assert.equal(bad.length, 0, report('共管停滯那一句在批准程序那一階讀錯了池子', bad));
});

test('S4d 無預警視察與第四座設施那兩則，聯合稽核那一頁演過之後才抽得到', async () => {
  const bad = [];

  /* 季末新聞：簽約之後，聯合稽核那一頁演過之前兩百季沒有無預警視察那一則；演過之後兩百季抽得到 */
  const pact = await makeState({ united: true, pact: 90, turn: 40 });
  const told = [[], []];
  seedRng(11);
  try {
    for (let i = 0; i < 400; i++) {
      if (i === 200) pact.seen.pactAudit = true;
      pact.news = [];
      pact.pact = 90;
      pact.united = true;
      pactTick(pact);
      told[i < 200 ? 0 : 1].push(...pact.news.map((line) => strip(line)).filter((line) => line.includes('共管理事會')));
    }
  } finally { unseedRng(); }
  if (told[0].length < 20) bad.push('季末新聞：聯合稽核之前兩百季只推了 ' + told[0].length + ' 則');
  if (told[0].some((line) => line.includes('無預警視察'))) bad.push('季末新聞：聯合稽核那一頁演過之前就抽到了無預警視察那一則');
  if (!told[1].some((line) => line.includes('無預警視察'))) bad.push('季末新聞：聯合稽核那一頁演過之後兩百季都沒有抽到無預警視察那一則');

  /*
   * 簽後事件池：其餘幾則都演過，只剩聯合稽核與第四座設施；十二顆種子各抽到第一則為止，第一則一定是聯合稽核
   * （兩則同權重，第四座設施提早進池的話十二顆裡幾乎一定有一顆先抽到它）；演過之後第四座設施抽得到
   */
  const site = PACT_EVENTS.find((one) => one.id === 'pactTheirSite');
  for (let seed = 1; seed <= 12; seed++) {
    const signed = await makeState({ united: true, unitedTurn: 10, turn: 20, pact: 90, money: 1e6 });
    for (const one of PACT_EVENTS) if (one.id !== 'pactAudit' && one !== site) signed.seen[one.id] = true;
    seedRng(100 + seed);
    try {
      for (let n = 0; n < 40 && !signed.seen.pactAudit && !signed.seen.pactTheirSite; n++) {
        signed.pactCd = 0;
        await pages(() => pactEvent(signed), '1');
      }
      if (signed.seen.pactTheirSite) bad.push('簽後事件池：種子 ' + (100 + seed) + ' 在聯合稽核那一頁之前就抽到了第四座設施那一則');
      else if (!signed.seen.pactAudit) bad.push('簽後事件池：種子 ' + (100 + seed) + ' 四十季都沒有抽到聯合稽核（探針壞了）');
      else {
        for (let n = 0; n < 40 && !signed.seen.pactTheirSite; n++) {
          signed.pactCd = 0;
          await pages(() => pactEvent(signed), '1');
        }
        if (!signed.seen.pactTheirSite) bad.push('簽後事件池：種子 ' + (100 + seed) + ' 聯合稽核演過之後四十季都沒有抽到第四座設施那一則');
      }
    } finally { unseedRng(); }
  }
  assert.equal(bad.length, 0, report('無預警視察與第四座設施那兩則沒有排在聯合稽核之後（季末新聞、簽後事件池）', bad));
});
