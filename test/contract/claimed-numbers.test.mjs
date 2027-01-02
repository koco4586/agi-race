import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 畫面寫的數字 = 實際發生的。
 *
 * 一條檢查一句畫面上的字：
 *   付不起的時候        需要額進位（usdUp）、手上的錢捨去（usdDown），兩個顯示一定不同；
 *                      行動選單的理由、儀表板、結局頁各走該走的那一支
 *   事件選項的灰項      理由印的是要有多少錢才能選（選項價加半次訓練的錢），不是只印選項價
 *   推動共管兩句        括號裡的數是這一次推完那一刻的：有進展印推了多少、推到幾分與推完那一刻的那一階；
 *                      停滯印 nudgeAccord 實際推了多少、停在幾分，頂在 96 的時候是「沒有前進」
 *   彩虹級那一位加入    人才印名冊那一份加 fx 那一份、夾到 100 之後的差；差是 0 就不印（探針演過風險揭露頁）
 *   結局頁的起始資金    這一局真正的起始資金：難度給的加上開局的增減
 *   結局頁的日期        最後玩過的那一季；結束之後回顧時間線的頁首同一季，遊戲中照舊
 *   紅隊演練            對齊印實際加的量
 *   側寫加乘與聯合訓練  印 clampAll 收完之後落地的差；放大整個被地板截掉就不印加乘那一行（聯合訓練的探針演過風險揭露頁）
 *   自動結算的後續      帳上扣的是基準 × 那一則的曲線（帶 wage 的薪資那一則 wageInflation，不帶的調查罰款那一則
 *                      smallSpendInflation），金框排出去的也是；結算行印的就是那一筆
 *                      （金框排出去的舊廠來信是決定型抉擇：按第一項，它就是原本那一支）
 *   結局的經歷          「你沒有走到的那些」第一句印這一局經歷了幾則、全部幾則（不寫「則事件，全部有」那個舊寫法，設計定的）
 *   C9 一個數一支函式   落差（derive.mjs 的 gapPrinted：能力減夾過的對齊）、演過幾格（rivals.mjs 的 playsWith：
 *                      升級格與拜訪格都算）、歷史級的分子（missed.mjs 的 historicCount：時間線的金框與深紅框）、
 *                      能力那一格（derive.mjs 的 capPrinted：往下取到小數一位）。四種局（對齊頂到 100、拜訪拒絕兩次、
 *                      演過三則故事線的歷史級頁、能力 99.95）：儀表板、狀態條、結局頁與結算頁印的數跟那一支的回傳逐字相同
 *
 * 這一檔不能 enableAuto()：無人值守下 out() 是空操作，畫面一行都收不到。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { round1, seedRng, strip, unseedRng, usd, usdDown, usdUp } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { capPrinted, clampAll, costOf, gameDate, gapPrinted, smallSpendInflation, trainCost, wageInflation } = await import('../../src/derive.mjs');
const { LEVELS } = await import('../../src/core/levels.mjs');
const { accordPhase } = await import('../../src/core/tables.mjs');
const { rivalEvent, playsWith } = await import('../../src/rivals.mjs');
const { PLAYS_LABEL, aftermathLines } = await import('../../src/aftermath.mjs');
const { historicCount, missedLines } = await import('../../src/missed.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { showEnding } = await import('../../src/endings.mjs');
const { effect, optionItems } = await import('../../src/events.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { snapshot, weighOutcome } = await import('../../src/memory.mjs');
const { ACTION_ACCORD, PACT_EVENTS } = await import('../../src/storylines/accord.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { grantLegend } = await import('../../src/legends/legends.mjs');
const { timelineScreen, tl } = await import('../../src/timeline.mjs');

T.setNoPause(true);

/* 跑 fn，收它畫出來的行（去色碼） */
async function draw(fn) {
  T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(null).map(strip); }
  return lines;
}

/* 結局頁整頁；亂數先上種子再還原 —— 「你沒有走到的那些」會抽人 */
async function endingLines(state) {
  seedRng(20261002);
  try { return await draw(() => showEnding(state, 'TIMEOUT', { rival: 'Heliacal Dynamics' })); } finally { unseedRng(); }
}

const tick = () => new Promise((done) => setTimeout(done, 1));
/* 一段字裡的每一個數 */
const numsIn = (t) => [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]);

/*
 * 跑 fn：停在 select() 上就收那一幀（去色碼）、按 label 那一項的數字鍵，回傳那一幀與按下去之後畫的每一行；
 * 沒有停在選單上，frame 是空的、lines 是整段畫的
 */
async function throughFrame(fn, label) {
  let done = false;
  let error;
  let frame = [];
  let lines = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 600 && !done; turn++) {
      await tick();
      if (done || process.stdin.listenerCount('keypress') === 0) continue;
      frame = T.capEnd(null).map(strip);
      T.capBegin();
      const row = frame.slice().reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
      const key = row.match(/(\d+)\.\s/)[1];
      process.stdin.emit('keypress', key, { name: key });
    }
    await run;
  } finally {
    lines = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  assert.equal(error, undefined, '跑的那一段丟了錯：' + String(error && error.stack));
  return { frame, lines };
}

/* 跑一個停在 select() 上的畫面：收第一幀，按 label 那一項的數字鍵，等它返回 */
async function firstFrame(fn, label) {
  T.capBegin();
  const run = fn();
  let frame = null;
  try {
    for (let turn = 0; turn < 600 && !frame; turn++) {
      await tick();
      if (process.stdin.listenerCount('keypress') > 0) { frame = T.capEnd(null).map(strip); T.capBegin(); }
    }
    assert.ok(frame, '畫面沒有停在選單上');
    const row = frame.slice().reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
    const key = row.match(/(\d+)\.\s/)[1];
    process.stdin.emit('keypress', key, { name: key });
    await run;
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  return frame;
}

describe('畫面寫的數字 = 實際發生的', () => {
  test('付不起的時候：需要額進位、手上的錢捨去，兩個數一定不同', async () => {
    const TABLE = [
      [182.84, '$183M', '$183M', '$182M'],
      [183, '$183M', '$183M', '$183M'],
      [999.2, '$999M', '$1.0B', '$999M'],
      [1234, '$1.2B', '$1.3B', '$1.2B'],
      [9999.9, '$10.0B', '$10B', '$9.9B'],
      [274440, '$274B', '$275B', '$274B'],
      [1234567, '$1.23T', '$1.24T', '$1.23T'],
    ];
    for (const [value, plain, up, down] of TABLE) {
      assert.deepEqual([usd(value), usdUp(value), usdDown(value)], [plain, up, down],
        `${value} 的四捨五入、進位、捨去三種印法該是 ${plain}、${up}、${down}`);
    }
    assert.deepEqual([usd(-182.3), usdDown(-182.3)], ['-$182M', '-$183M'],
      '負的錢：四捨五入該印 -$182M，捨去往更負的那一邊該印 -$183M');

    /* 四個尺度、各幾個差距：手上的錢比需要額少，印出來就不是同一個數 */
    const same = [];
    for (const need of [183, 640.5, 999.2, 1000, 1234, 5000, 9999.9, 1e4, 274440, 999999, 1e6, 1234567, 9999999, 1e7, 3.3e7]) {
      for (const gap of [0.001, 0.16, 0.5, 1, 7, 50, 100, 999, 1000, 9999, 1e4]) {
        const have = need - gap;
        if (have >= 0 && usdDown(have) === usdUp(need)) same.push(`手上 ${have} 對需要 ${need}：兩個印成同一個數：${usdUp(need)}`);
      }
    }
    assert.equal(same.length, 0, report('手上的錢比需要額少，捨去與進位卻印成同一個數', same));

    /* 試玩那一季：擴建價 183、資金 182.84 —— 理由「需 $183M」，儀表板與結局頁 $182M */
    const build = ACTIONS.find((a) => a.id === 'compute');
    const state = await makeState({ cap: 13.22, compute: 10, money: 182.84 });
    assert.equal(costOf(state, build), 183, '探針的狀態沒有落在擴建價 183');
    const item = actionItems(state).find((it) => it.value === 'compute');
    assert.ok(item.disabled && item.reason.includes('需 $183M'), '擴建那一項該是灰的、理由寫進位的「需 $183M」，實際是：' + item.reason);
    const moneyRow = header(state).map(strip).find((line) => line.includes('資金 '));
    assert.ok(moneyRow.includes('$182M') && !moneyRow.includes('$183M'), '儀表板的資金該是捨去的 $182M、不是進位的 $183M：' + moneyRow);
    assert.ok(statusStrip(state).map(strip).join('\n').includes('$182M'), '狀態條的資金不是捨去的那一個');
    const end = (await endingLines(state)).find((line) => line.includes('資金'));
    assert.ok(end.includes('$182M'), '結局頁的資金該是捨去的 $182M：' + end);

    /* 四個紀元：理由裡的數字是進位的那一個，而且至少有幾項跟四捨五入的不同 */
    let differs = 0;
    for (const cap of [20, 45, 75, 95]) {
      const poor = await makeState({ cap, compute: 30 + cap, money: 0 });
      poor.dawn.revealed = true;
      for (const it of actionItems(poor).filter((one) => /資金不足/.test(one.reason || ''))) {
        const c = costOf(poor, ACTIONS.find((a) => a.id === it.value));
        assert.ok(it.reason.includes('需 ' + usdUp(c) + '）'), `cap ${cap} ${it.label}：${it.reason}`);
        if (usd(c) !== usdUp(c)) differs++;
      }
    }
    assert.ok(differs >= 4, `只有 ${differs} 項的進位跟四捨五入不同，探針沒有量到`);
  });

  test('事件選項的灰項：理由印要有多少錢才能選（選項加半次訓練的錢）', async () => {
    const e = { opts: [{ label: '要錢的那一項', cost: 12, fx: () => '' }, { label: '不要錢的那一項', fx: () => '' }] };
    const reasonOf = (bar) => '資金不足（需 ' + usdUp(bar) + '：選項加半次訓練的錢）';
    /* 試玩那一季：選項 $66M、半次訓練 $49M，資金 $113.5M */
    const seen = await makeState({ cap: 12.2, compute: 8, money: 113.5 });
    const first = optionItems(seen, e)[0];
    assert.ok(first.disabled, '資金 $113.5M 對門檻 $115M 應該是灰的');
    assert.equal(first.reason, '資金不足（需 $115M：選項加半次訓練的錢）',
      '資金 $113.5M 那一季，灰項的理由該印門檻 $115M，實際是：' + first.reason);
    for (const cap of [12.2, 20, 45, 75, 95]) {
      const state = await makeState({ cap, compute: 30 + cap });
      const price = Math.round(12 * smallSpendInflation(state));
      const bar = price + trainCost(state) * 0.5;
      state.money = (price + bar) / 2;
      const items = optionItems(state, e);
      assert.ok(items[0].disabled, `cap ${cap}：資金在選項價與門檻之間，應該是灰的`);
      assert.equal(items[0].reason, reasonOf(bar), `cap ${cap}：灰項的理由該印門檻（選項價加半次訓練的錢），實際是：${items[0].reason}`);
      state.money = bar;
      assert.ok(!optionItems(state, e)[0].disabled, `cap ${cap}：資金等於門檻，應該按得下去`);
    }
    /* 98 欄整句看得到；46 欄看得到「✗ 資金不足（需 <門檻>」 */
    for (const [cols, want] of [[98, ' ✗ ' + reasonOf(115)], [46, ' ✗ 資金不足（需 $115M']]) {
      fixTerm(cols, 44);
      U.syncW();
      try {
        const rows = T.menuLines({ title: '你要怎麼做？', allowQuit: false }, optionItems(seen, e), 1).map(strip);
        assert.ok(rows.some((line) => line.includes(want)), `${cols} 欄：\n${rows.join('\n')}`);
      } finally { fixTerm(100, 44); U.syncW(); }
    }
  });

  test('推動共管兩句印這一次推完的數：有進展推到幾分與那一階，停滯實際推了多少', async () => {
    /* 公信力、監管、地位壓到 0 的一局，推一次共管、收結算句；dawnCap 是曙光的能力 */
    const pushOnce = async (from, dawnCap, seed) => {
      const state = await makeState({ cap: 80, trust: 0, align: 0, reg: 0, stage: 0, incidents: 0, coverups: 0,
        accord: from, money: 1e9 });
      state.dawn.cap = dawnCap;
      state.dawn.revealed = true;
      state.log = [];
      seedRng(seed);
      try { await ACTION_ACCORD.run(state); } finally { unseedRng(); }
      return state;
    };
    /* 停滯：跟曙光差 70，成功率 0.10，種子 2 的第一擲是 0.81 */
    for (const [from, want, after] of [[99, '共管協議沒有前進（停在 99 / 100）', 99],
      [95, '共管協議 +1（停在 96 / 100）', 96], [50, '共管協議 +3（停在 53 / 100）', 53]]) {
      const state = await pushOnce(from, 10, 2);
      const line = state.log.map(strip).find((one) => one.includes('停滯'));
      assert.ok(line, `進度 ${from}：這一擲沒有落在失敗那一支`);
      assert.ok(line.endsWith('停滯：' + want), `進度 ${from}：停滯那一句應該以「停滯：${want}」結尾，印的是：${line}`);
      assert.equal(state.accord, after, `進度 ${from}：停滯之後的進度應該是 ${after}，實際是 ${state.accord}`);
    }
    /* 有進展：跟曙光勢均力敵，成功率 0.46，種子 1 推得動；從 70 推過 75，推完那一刻換到下一階 */
    const pushed = await pushOnce(70, 80, 1);
    const line = pushed.log.map(strip).find((one) => one.includes('有進展'));
    assert.ok(line, '進度 70、跟曙光勢均力敵、種子 1：這一擲沒有落在推得動那一支');
    const phase = accordPhase(pushed.accord).n;
    assert.notEqual(phase, accordPhase(70).n, `探針壞了：推之前與推完都是「${phase}」，分不出那一階讀的是哪一刻`);
    const want = '共管協議 +' + (pushed.accord - 70) + '（推到 ' + pushed.accord + ' / 100 · ' + phase + '）';
    assert.ok(line.endsWith('有進展：' + want), `進度 70：有進展那一句應該以「有進展：${want}」結尾，印的是：${line}`);
  });

  test('彩虹級那一位加入（抉擇頁按合作）：人才印夾到 100 之後實際加的量', async () => {
    const dean = REAL_LEGENDS.find((entry) => entry.id === 'jdean');
    for (const [talent, want] of [[95, '人才 +5'], [100, null], [50, '人才 +30']]) {
      /* 演過風險揭露頁：人才那一段後面接著安全債那一段（「人才 +5、」的頓號在那裡） */
      const state = await makeState({ cap: 60, money: 1e6, cancerGift: 2, talent, riskSeen: true });
      const computeFrom = state.compute;
      /* 種子 1 的第一個 rand() 是 0.1767：算力那一擲是 17，不是區間的端點（抉擇頁有人按鍵，不抽亂數） */
      seedRng(1);
      let lines;
      let frame;
      try { ({ frame, lines } = await throughFrame(() => grantLegend(state, dean), dean.take.label)); } finally { unseedRng(); }
      assert.ok(frame.some((line) => line.trim() === '你要怎麼做？'), '到來那一頁沒有停在抉擇頁');
      const row = lines.find((line) => line.includes('算力 +'));
      assert.ok(row, '那一頁沒有效果行');
      assert.equal(Number(row.match(/算力 \+(\d+)/)[1]), state.compute - computeFrom, `算力：${row}`);
      if (want) assert.ok(row.includes(want + '、'), `人才 ${talent}：${row}`);
      else assert.ok(!row.includes('人才'), `人才 ${talent}：${row}`);
      assert.equal(state.talent, Math.min(100, talent + 30), `人才 ${talent}：加入之後人才該是加 30 再夾到 100，實際是 ${state.talent}`);
    }
  });

  test('結局頁的起始資金是這一局的（難度給的加上開局的增減）', async () => {
    const got = {};
    for (const company of COMPANIES) {
      const state = newGame(company, DIFFS.normal);
      const start = usd(state.money);
      Object.assign(state, { money: 8.4e5, cap: 96, turn: 48, year: 2038, q: 1 });
      const line = (await endingLines(state)).find((one) => one.includes('起始'));
      assert.ok(line.includes('起始 ' + start + ' '), `${company.key}：${line}`);
      got[company.key] = start;
    }
    assert.equal(got.hangzhou, '$342M', '開源那一格那一局的起始資金該是 $342M，實際是 ' + got.hangzhou);
    assert.notEqual(got.garage, usd(DIFFS.normal.money), '車庫那一局的起始資金跟難度給的一樣：開局的增減沒有算進去');
  });

  test('結局頁與結束後的時間線：日期是最後玩過的那一季', async () => {
    for (const [year, q, turn, want] of [[2039, 1, 52, '2038 年 Q4 · 共 52 季'], [2038, 3, 50, '2038 年 Q2 · 共 50 季']]) {
      const state = await makeState({ year, q, turn, money: 8.4e5 });
      const lines = await endingLines(state);
      assert.ok(lines.some((line) => line.includes(want)), `${year} Q${q}：\n${lines.slice(0, 20).join('\n')}`);
    }
    const state = await makeState({ year: 2039, q: 1, turn: 52 });
    const final = await firstFrame(() => timelineScreen(state, true), '結束回顧');
    assert.ok(final.some((line) => line.includes('2026 Q1 — 2038 年 Q4')),
      '結束之後回顧的時間線，頁首該到最後玩過的那一季 2038 年 Q4，前四行是：\n' + final.slice(0, 4).join('\n'));
    const inGame = await firstFrame(() => timelineScreen(state), '返回');
    assert.ok(inGame.some((line) => line.includes('2026 Q1 — ' + gameDate(state))),
      '遊戲中的時間線，頁首該到這一季 ' + gameDate(state) + '，前四行是：\n' + inGame.slice(0, 4).join('\n'));
  });

  test('紅隊演練：對齊印實際加的量', async () => {
    const redteam = ACTIONS.find((a) => a.id === 'redteam');
    for (const align of [117, 20]) {
      const state = await makeState({ cap: 70, align, money: 1e9 });
      state.log = [];
      redteam.run(state);
      const moved = round1(state.align - align);
      const line = state.log.map(strip).find((one) => one.includes('紅隊演練'));
      assert.ok(moved > 0 && line.endsWith('，對齊 +' + moved), `對齊 ${align}：實際 +${moved}，印「${line}」`);
    }
  });

  test('側寫加乘與聯合訓練：印 clampAll 收完之後落地的差', async () => {
    /* choiceEvent 的順序：選項 → clampAll → weighOutcome → clampAll */
    const choose = (state, opt, prof) => {
      const before = snapshot(state);
      opt.fx(state);
      clampAll(state);
      const w = weighOutcome(state, opt, prof, before);
      clampAll(state);
      return w;
    };
    const mend = { label: '補', fx: effect({ debt: -6 }) };
    const eaten = await makeState({ debt: 3.65 });
    assert.equal(choose(eaten, mend, { mend: 5 }), null, '放大整個被地板截掉，不該有加乘那一行');
    assert.equal(eaten.debt, 0, '安全債 3.65 補 6 之後該夾到 0，實際是 ' + eaten.debt);
    const room = await makeState({ debt: 20 });
    assert.equal(choose(room, mend, { mend: 5 }).fx, '安全債 -6 → -7.8', '安全債 20 補 6、側寫加乘之後，加乘那一行該印 clampAll 收完落地的差');

    const joint = PACT_EVENTS.find((e) => e.id === 'pactJointRun').opts[0];
    const state = await makeState({ debt: 3.65, trust: 95, board: 60, pact: 50, riskSeen: true });
    const said = joint.fx(state);
    for (const want of ['公約履約 +20', '安全債 -3.7', '公眾信任 +5', '董事會信心 -8']) {
      assert.ok(said.includes(want), `少了「${want}」：${said}`);
    }
    assert.ok(!/安全債 -12|公眾信任 \+10/.test(said), '聯合訓練那一行印了放大之前、沒落地的量：' + said);
    clampAll(state);
    assert.deepEqual([state.debt, state.trust], [0, 100], '聯合訓練之後 clampAll：安全債該夾到 0、信任該夾到 100');
  });

  test('自動結算的後續：帳上扣的是基準 × 那一則的曲線（帶 wage 的 wageInflation），結算行印的就是那一筆', async () => {
    /*
     * 連鎖排的兩則（加薪的後續帶 wage、調查罰款那一則不帶，兩則都是自動結算的那一種）與金框排的一則（舊廠來信）；
     * 基準是 fx 在沒換算之前扣的量，不寫死
     */
    for (const id of ['salary_spiral', 'probe_finding', 'hist2_old_plants']) {
      const f = CHAIN_FOLLOWUPS[id];
      assert.equal(Boolean(f.wage), id === 'salary_spiral', id + '：帶不帶 wage（薪資那一則帶、調查罰款與舊廠來信不帶）');
      const raw = await makeState({ cap: 50, money: 1e7 });
      f.fx(raw, {});
      const base = 1e7 - raw.money;
      assert.ok(base > 0, id + ' 應該是扣錢的後續');
      for (const cap of [30, 70, 95]) {
        const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
        state.pending = [{ at: state.turn, id, data: {} }];
        /* 決定型的那一則先停在抉擇頁：按第一項，收結果頁 */
        const lines = f.decide ? (await throughFrame(() => runPending(state), f.decide[0].label)).lines
          : await draw(() => runPending(state));
        const spent = 1e7 - state.money;
        /* 帶 wage 的（薪資那一則）走人的價碼，其餘走 smallSpendInflation */
        const [curve, name] = f.wage ? [wageInflation, 'wageInflation'] : [smallSpendInflation, 'smallSpendInflation'];
        const want = base * curve(state);
        assert.ok(Math.abs(spent - want) < 1e-6,
          `${id} cap ${cap}：扣了 ${spent}，基準 ${base} × ${name} 是 ${want}`);
        assert.ok(lines.some((line) => line.includes('資金 -' + usd(spent))),
          `${id} cap ${cap}：結算行沒有印 ${usd(spent)}`);
      }
    }
    /* 探針：兩條曲線在高能力分得開，不然上面比不出帶 wage 的走的是哪一條 */
    const high = await makeState({ cap: 95, compute: 125 });
    assert.ok(wageInflation(high) < smallSpendInflation(high) * 0.8, '能力 95 的兩條曲線沒有分開');
  });

  test('結局「你沒有走到的那些」第一句印這一局經歷了幾則、全部有幾則', async () => {
    const end = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    const seen = [...MINOR.slice(0, 5), ...CHAINS.slice(0, 2)];
    for (const one of seen) end.seen[one.id] = true;
    const text = missedLines(end).map((l) => strip(l).trim()).join('');
    const nums = numsIn(text);
    assert.ok(nums.includes(seen.length) && nums.includes(MINOR.length + CHAINS.length), '經歷了幾則、全部幾則沒印出來：' + text);
    assert.ok(!text.includes('則事件，全部有'), '那一句還是舊的那個寫法（「則事件，全部有」）：' + text);
  });

  test('C9 落差、演過幾格、歷史級、能力顯示各一支函式：儀表板、狀態條、結局頁與結算頁印的就是它的回傳', async () => {
    const num = (line, re) => { const m = line && line.match(re); return m ? m[1] : null; };
    const statLine = async (state) => (await endingLines(state)).find((line) => line.includes('能力') && line.includes('落差'));

    /* 對齊頂到 100（能力 102.2、對齊 105）：對齊印 100，落差是 102.2 減 100，不是夾成 0 */
    const top = await makeState({ cap: 102.2, align: 105, alignSeen: true, riskSeen: true });
    const gap = String(round1(gapPrinted(top)));
    assert.equal(gap, '2.2', '前提：gapPrinted 是能力減夾過的對齊');
    const gapDash = num(header(top).map(strip).find((line) => line.includes('落差 ')), /落差 (\d+(?:\.\d+)?)/);
    const gapEnd = num(await statLine(top), /落差\s+(\d+(?:\.\d+)?)/);
    assert.deepEqual([gapDash, gapEnd], [gap, gap], '儀表板與結局頁的落差');

    /* 能力 99.95：往下取到小數一位印 99.9，等級照舊 L9（不會印成 100 配 L9） */
    const near = await makeState({ cap: 99.95 });
    const cap = String(round1(capPrinted(near)));
    assert.equal(cap, '99.9', '前提：capPrinted 往下取一位');
    const capDash = num(header(near).map(strip).find((line) => line.includes(LEVELS[9].n)), /(\d+(?:\.\d+)?)\s+L9 /);
    const capStrip = num(statusStrip(near).map(strip).join('\n'), /能力 (\d+(?:\.\d+)?) L9/);
    const capEnd = num(await statLine(near), /能力\s+(\d+(?:\.\d+)?)/);
    assert.deepEqual([capDash, capStrip, capEnd], [cap, cap, cap], '儀表板、狀態條、結局頁的能力');

    /* 演過三則故事線的歷史級頁、十九則金框一則都沒演：結局頁「走到 N 個」的 N 是 historicCount，那一句不寫分母 */
    const story = await makeState();
    for (const [kind, text] of [['historic', '探針一'], ['crimson', '探針二'], ['historic', '探針三']]) tl(story, kind, text, '');
    const count = historicCount(story);
    assert.equal(count, 3, '前提：時間線上三筆歷史級');
    seedRng(20261105);
    let missed;
    try { missed = missedLines(story).map((line) => strip(line).trim()).join(''); } finally { unseedRng(); }
    assert.equal(num(missed, /歷史級的時刻你走到\s*(\d+)\s*個/), String(count), '結局頁的歷史級分子');
    const sentence = missed.split('。').find((one) => one.includes('歷史級的時刻')) || '';
    assert.ok(!sentence.includes('全部有'), '歷史級那一句還寫分母：' + sentence);

    /* 拜訪拒絕兩次：升級格兩格、拜訪格兩格（都按「先不要」），結算頁那一項的次數是演過的四格，不是拜訪的兩次 */
    const cell = (id, extra) => ({ id, co: 'helion', kicker: '測試', t: '探針 ' + id, b: ['一行。'],
      opts: [{ label: '先不要', hint: '', fx: () => '' }, { label: '答應', hint: '', fx: () => '' }], ...extra });
    const rival = await makeState({ valTier: 3, rel: { helion: 1, changming: 0, aurelian: 0, covenant: 0 } });
    rival.relAt.helion[1] = { turn: 5, y: 2027, q: 2 };
    const before = { events: [cell('probe_hel2', { lvl: 2 })], visits: [cell('probe_hv1', { n: 1 }), cell('probe_hv2', { n: 2 })] };
    for (let q = 0; q < 9; q++) await throughFrame(() => rivalEvent(rival, before), '先不要');
    assert.deepEqual([rival.rel.helion, rival.relTrades.helion], [2, 2], '前提：升到第二級、兩次拜訪都按了先不要');
    const after = { events: [cell('probe_hel3', { lvl: 3, accept: 1 })], visits: [] };
    for (let q = 0; q < 3 && rival.rel.helion < 3; q++) await throughFrame(() => rivalEvent(rival, after), '答應');
    assert.equal(rival.rel.helion, 3, '前提：第三級那一格按了答應');
    const plays = playsWith(rival, 'helion');
    assert.equal(plays, 4, '演過四格（兩格升級、兩格拜訪；拒絕的拜訪也演過）');
    /* 那一項的標籤是 aftermath.mjs 的 PLAYS_LABEL：「標籤　N 次」 */
    const row = aftermathLines(rival, 'ALIGNED').map((line) => strip(line).trimStart())
      .find((line) => line.startsWith(PLAYS_LABEL + '　'));
    assert.equal(num(row && row.slice(PLAYS_LABEL.length), /^　(\d+) 次/), String(plays), '結算頁演過幾格的次數：' + row);
  });
});
