import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, allFxSources, fixTerm, load, makeState, report, srcFiles } from '../helpers.mjs';

/*
 * 風險揭露頁演過之前，玩家讀不到安全債的數，行動選單上也不提安全債；不印的只有字，state.debt 照樣加減。
 * 揭露之前減了 1 以上的那一筆，結算句接一句不帶數的交代（derive.mjs 的 DEBT_QUIET 兩句，照印過幾次輪著印）；
 * 事件選項說明的方向符號（不帶數）照舊。
 * 為什麼：那一頁寫明安全債是什麼之前，儀表板上沒有它；別的地方先印它的數或先提它，玩家找不到它在哪、也不知道它是什麼。
 * 減了卻一句都不提，玩家做了那件事也看不出做了什麼。
 *
 * 規矩「風險揭露頁演過之前不印安全債」：這一支是家，檢查它的是 DR1～DR20、DR23、DR24、DR28、DR29、DR35～DR38、B2。
 *
 * 排法：前半是只檢查一處的（量一頁、一則、一支函式，紅的時候那一句就寫那一處），越多處共用的那一步排越前面；後半紅的時候
 * 只列清單（掃整場、整池、每一位或每一處，test/helpers.mjs 的 report()）。共用的一步壞了、十幾條一起紅的時候，
 * 紅字最前面是直接量那一步的那一條。
 *
 * 前半，只檢查一處的（照共用的程度排）：
 *   B2   閘本身與每一筆帳都經過的那幾步：debtShown、帶 state 的 debtDropText、effect() 的帳、手寫的帳（measuredLedger）揭露前
 *        不提安全債；只加安全債的那一行整行不印；接著整池閘門關與開跑出來的 state 逐位元相同
 *   DR10 那一句（debtQuiet）照印過幾次輪、不抽亂數；沒接的那幾次不算一次
 *   DR11 減不到 1、加安全債、揭露之後都不接
 *   DR12 隔一季減一次也輪得到兩句（事件的帳、對齊研究）
 *   DR9  那兩句不帶數字、不寫「安全債」、兩句不同
 *   DR15 手寫的帳自己不接，經結算才接（字串接最後、陣列另起一行）
 *   DR16 tail 在那一句前面
 *   DR17 接選項放大的那一段不印成「。；」
 *   DR7  字已經以「。」結尾時，接那一句不再多收一個「。」。自己畫頁的那四頁（DR5）的結算句現在沒有一頁以「。」結尾，
 *        造不出這一種頁，所以這一條直接叫 derive.mjs 的 debtQuietTail、綁著這個名字
 *   DR24 別處記下的那一筆不接到下一頁
 *   DR18 對齊研究：揭露前那一句在結算句的下一行，揭露後照印安全債
 *   DR19 紅隊演練：揭露前那一句取代原本那一句、同一行，揭露後照印安全債
 *   DR23 安全鏈第一階（那一張表不匯出，DR20 掃不到）：揭露前減了安全債，時間線那一筆最後接那一句
 *   DR28 選項結算回頭補那一支（weighOutcome 放大安全債）：揭露前結算句與時間線不帶安全債、why 那一行在；
 *        側寫沒把那一筆放大（沒彎就沒有 why 那一行），先紅「前提沒成立」
 *   DR29 揭露頁演過之前，儀表板上沒有「安全債」三個字（演過之後那三個字怎麼印，在 dash-bounds.test.mjs 的 B5～B8）
 *   DR38 疫苗那封信（金框 thirtyDays）兩項的結算句：揭露前兩行都不帶安全債；揭露後第一行（兩項共有的那一行）帶、
 *        第二行不帶（這一則要能力 46 以上才演，整場走不到揭露前）
 *   DR35 按住發表會那一行：揭露前不印安全債、揭露後印（發表會要能力 85 的局，整場走不到揭露前）
 *   DR36 那句話回來的那一則：揭露前不印安全債、揭露後印
 * 後半，紅的時候只列清單的：
 *   DR1  四個開局各走四場到風險揭露為止，每一次停在選單上的那一幀都沒有帶數的安全債，行動選單上也不提安全債；
 *        查看資訊底下的每一頁都開過，訓練、招募、取得情報、對齊研究、推出產品都按過。一處一處列的測試不會檢查沒列到的頁；
 *        這一條不必列出有哪幾處，紅了就是有一頁不對。探針沒走到揭露、沒讀到選單、有一項十六場都沒按到，
 *        先紅「前提沒成立」，不混進讀得到安全債的那一張
 *   DR2  列人物效果的頁（招募選單、名冊頁、主動來信、人物到來）揭露前不列安全債；人物到來四個開局 × 每一位，效果行帶
 *        每季安全債的，揭露前那一段拿掉、同一行後面的字照接，揭露後那一整行照印。整場走下來，揭露前公信力多半
 *        不夠，帶安全債效果的人很少上得了名單，所以這幾頁用造的局直接畫
 *   DR3  行動選單每一項的說明揭露前不提安全債（安全債高、中、低三種局）。紅隊演練揭露前只在少數幾季上選單，整場走不到
 *   DR4  取得對手技術情報的結算句（含事情曝光那一行）揭露前不印安全債的數。這一項自動的按法很少按到曝光那一支
 *   DR5  自己畫頁、不經過 repriceRun 的四處（有人替你擋了一次、你停了、開源提案的全部開源與分級開放）揭露前減了 1 以上，
 *        畫面上接得到那一句、不帶數、不印成「。。」：好幾行的那兩頁那一句自己一行，一行字的那兩頁接在同一行、
 *        前面先收「。」；減不到 1 不接；揭露後不接、照印數。四處是同一件事，一條檢查，紅的時候列出是哪幾處
 *   DR6  不印的只有字：同一份局揭露頁演過與沒演過，同一顆種子跑完，數值與下一個亂數都相同（取得情報與 DR5 那四處）
 *   DR8  src/ 每一處會在揭露前記一筆、等人接那一句的呼叫（debtDropText 帶 state、measuredLedger 的欄位寫著 'debt'），
 *        要嘛寫在內容的 fx 裡（遊戲照 repriceRun 跑、跑完接），要嘛同一個函式自己接（debtQuietTail 或 debtQuiet），
 *        要嘛在 AFTER 名單上（揭露之後才演，或只加安全債）。多一處沒人接的就紅，點到檔與行；讀不出來的寫法在 DR8 上面
 *   DR37 AFTER 名單寫的理由：揭露之後才演的那幾筆，揭露之前叫了也不演；只加安全債的那兩筆，揭露之前不減
 *   DR13 整池宣告式效果揭露前：減了 1 以上的最後接那一句、不印安全債
 *   DR14 整池宣告式效果揭露後：不接那一句、安全債那一段照印
 *   DR20 內容池每一支不是宣告式的效果（事件選項、後續、金框、傳奇與真人、共管這幾種）經結算：揭露前減了 1 以上的
 *        最後接那一句、只接一次、不帶數；同一局下一筆沒減的不帶過來；揭露後不接、安全債那一段照印。
 *        Halvorsen、Sokolov、Dean、Sanjay 與評估工具那一則的自建盲測，都要是揭露前減了的那一種
 *
 * 別處也檢查這一條的：rules-sections.test.mjs#R1（說明頁的段：說明頁自己看揭露過了沒有，不經 debtShown）。
 *
 * 揭露過的局：DR1 走整場（gameLoop），DR2～DR6 走遊戲自己記揭露的那一支（safety.mjs 的 checkRiskReveal，reveal 包著）；
 * 其餘的條直接造 riskSeen 開與關的局。字不寫死：比 derive.mjs 匯出的 DEBT_QUIET。
 * 前提：這一檔不呼叫 enableAuto() —— 無人值守下畫面一行都收不到、select() 自己選。停在 select() 上的畫面
 * 從外面按鍵（drive），100 × 44：說明不被截（46 欄會把「安全債」截成「安…」）。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { rand, round1, seedRng, strip, syncW, unseedRng, wrap } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);
const { DEBT_QUIET, actionHint, debtDropText, debtQuiet, debtQuietTail, debtShown, repriceRun, riskShown } = await import('../../src/derive.mjs');
const { FIELDS, bendJoin, choiceEvent, decideApply, effect, measuredLedger } = await import('../../src/events.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { actionItems, gameLoop } = await import('../../src/loop.mjs');
const { checkRiskReveal, checkSafetyChain, riskRevealPage } = await import('../../src/safety.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { ROSTER, hirePage, recruitPage, rosterScreen } = await import('../../src/roster.mjs');
const { LEGENDS, grantLegend } = await import('../../src/legends/legends.mjs');
const { LEGENDS_EXTRA } = await import('../../src/legends/legends-extra.mjs');
const { DEAN_FOLLOWUPS, REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { rollPlayerIncident } = await import('../../src/economy.mjs');
const { selfAskPage, selfHaltEvent } = await import('../../src/storylines/accord.mjs');
const { openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { GIFT_CHAINS } = await import('../../src/storylines/fate.mjs');
const { CHAIN_FOLLOWUPS_EXTRA, oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { sources: SOURCES } = await allFxSources();

const ORIGINS = ['garage', 'taipei', 'defense', 'hangzhou'];
const NL = String.fromCharCode(10);
/* 帶數的安全債：「安全債」後面接數字，中間可以隔一個正負號（「安全債 −−」那種方向符號不接數字）；- 放字元類第一個 */
const NUMBERED = /安全債\s*[-+−±]?\s*[0-9０-９]/;
/* 揭露後「有列出帶數的安全債」：只看同一行裡「安全債」後面幾個字之內有數字，不管字怎麼排 */
const SHOWN = /安全債[^0-9０-９\n]{0,8}[0-9０-９]/;
/* 結算句裡「安全債 -9」那種一段。字元類裡的 - 放第一個 */
const DEBT_CLAIM = /安全債\s*[-+−]/;
const MENU = '這一季，你要做什麼？';
const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });
const act = (id) => ACTIONS.find((one) => one.id === id);
/* 一局第一次印的那一句（沒有 DEBT_QUIET 的樹上是 undefined，讓那幾條各自紅，不整檔載不起來） */
const FIRST = (DEBT_QUIET || [])[0];
/* 一段字裡那一句出現幾次 */
const hitsOf = (text, line) => text.split(line).length - 1;
/* 畫面上接了 DEBT_QUIET 的哪一句（兩句輪著印，哪一句都算）；沒接回空字串 */
const quietIn = (text) => DEBT_QUIET.find((line) => text.includes(line)) || '';

/* 兩份 state（JSON 抄本）哪幾個鍵不同 */
function diffKeys(left, right) {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  return keys.filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]));
}
const copyOf = (state) => JSON.parse(JSON.stringify(state));

/*
 * 跑 fn；每一次停在 select() 上，把那一幀（去色碼）交給 next(frame) 挑一鍵（沒挑就按 1）。
 * 回傳每一幀、最後一鍵之後畫的行（rest）與兩樣接起來的每一行（lines）。label 寫進失敗訊息：哪一場、哪一處。
 */
async function drive(label, fn, next, limit = 6000) {
  const frames = [];
  let done = false;
  let error;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let k = 0; k < limit && !done; k++) {
      await tick();
      if (done || !listening()) continue;
      const frame = T.capEnd(null).map(strip);
      T.capBegin();
      frames.push(frame);
      press(next(frame) || '1');
    }
  } finally {
    rest = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  assert.ok(done, label + '：等了 ' + limit + ' 輪還沒返回（按了 ' + frames.length + ' 鍵）');
  await run;
  assert.equal(error, undefined, label + '：丟錯了\n' + String(error && error.stack));
  return { frames, rest, lines: [...frames.flat(), ...rest] };
}

/*
 * 跑 fn；每一次它停在選單上就按 key。回傳最後一鍵之後畫的行（去色碼）：按鍵之後選單重畫的那一幀不收，
 * 只留選完之後畫的那一頁（傳奇收下那一頁、選項結算）
 */
async function pressed(label, fn, key) {
  let done = false;
  let error;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      T.capEnd(null);
      T.capBegin();
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    rest = T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  await run;
  assert.equal(error, undefined, label + '：丟錯了\n' + String(error && error.stack));
  return rest.map(strip);
}

/* 把一份造的局走過風險揭露頁（遊戲自己記揭露的那一支）；那一頁沒畫出來就紅。回傳揭露那一步改了哪幾個鍵 */
async function reveal(state, label) {
  const before = copyOf(state);
  const kicker = riskRevealPage(state).kicker;
  const { lines } = await drive(label + '：風險揭露頁', () => checkRiskReveal(state), () => '1');
  assert.ok(lines.some((line) => line.includes(kicker)), label + '：造的局（能力 ' + state.cap + '）畫不出風險揭露頁，這一條等於沒測');
  return diffKeys(before, copyOf(state));
}

/* 一幀裡正在等鍵的那一份選單：從最後一個「1.」那一列起（按鍵那一刻 select 先把舊的那一份重畫一次）；cursor 是游標那一列 */
function waiting(frame) {
  let at = -1;
  for (let i = frame.length - 1; i >= 0 && at < 0; i--) if (/^\s*(?:❯\s*)?1\.\s/.test(frame[i])) at = i;
  const rows = (at < 0 ? [] : frame.slice(at)).map((line) => [line, line.match(/^\s*(?:❯\s*)?([0-9]|[-=h])\.\s+(.*)$/)])
    .filter(([, m]) => m).map(([line, m]) => ({ key: m[1], text: m[2], grey: m[2].includes('✗'), cursor: /^\s*❯/.test(line) }));
  return { rows, tail: at < 0 ? frame.slice(-8) : frame.slice(Math.max(0, at - 6)) };
}
/* 行動選單那幾行：標題那一行到「查看資訊」那一項 */
function menuBlocks(lines) {
  const out = [];
  lines.forEach((line, i) => {
    if (!line.includes(MENU)) return;
    const end = lines.findIndex((one, j) => j > i && one.includes('查看資訊'));
    out.push(lines.slice(i, end < 0 ? lines.length : end + 1));
  });
  return out;
}

/* ══ 前半：只檢查一處的，越多處共用的那一步排越前面 ══ */

/* ── B2：閘本身與每一筆帳都經過的那幾步 ── */

{
  /** 跑一支 fx，安全債的閘由 seen 決定。固定種子，兩次跑的是同一串亂數。 */
  async function runDeclText(fx, seen) {
    const state = await makeState({ cap: 50, money: 5e4, trust: 60, reg: 45, debt: 30, talent: 40, align: 45,
                                    alignSeen: true, riskSeen: seen });
    state.log = [];
    U.seedRng(7);
    let ret;
    try { ret = fx(state, {}); } finally { U.unseedRng(); }
    const lines = Array.isArray(ret) ? ret : [typeof ret === 'string' ? ret : ''];
    return { state, txt: strip([...lines, ...state.log].join('\n')) };
  }

  /*
   * 拿來逐位元比的那一份：摘要與閘門本身不算 state。閘門關著時揭露前那一句印過幾次（debtQuietN）與 debtDropText
   * 記下的那一筆（debtQuietDue）也不算：兩個都只給畫面用，模擬不讀（derive.mjs 的 DEBT_QUIET 那一段）。
   */
  function bare(state) {
    const copy = JSON.parse(JSON.stringify(state));
    delete copy.log;
    delete copy.riskSeen;
    delete copy.debtQuietN;
    delete copy.debtQuietDue;
    return JSON.stringify(copy);
  }

  test('B2 安全債等風險揭露頁演完才上結算句：演完之前不印字，數照算', async () => {
    const shut = await makeState({ debt: 30 });
    const open = await makeState({ debt: 30, riskSeen: true });
    assert.equal(debtShown(shut), false, '新的一局還沒演過揭露頁');
    assert.equal(debtShown(open), true, '演過揭露頁（riskSeen）的局，debtShown 該是 true');
    assert.equal(debtDropText(30, 21, shut), '', '揭露之前帶 state 的 debtDropText（安全債 30 → 21）該是空字串');
    assert.equal(debtDropText(30, 21, open), '安全債 -9', '揭露之後帶 state 的 debtDropText（安全債 30 → 21）該印「安全債 -9」');
    assert.equal(debtDropText(30, 21), '安全債 -9', '不傳 state 的呼叫端照印');

    const decl = { money: -12, debt: -9, board: -3 };
    const shutTxt = effect(decl)(shut, {});
    const openTxt = effect(decl)(open, {});
    assert.equal(shut.debt, 21, 'state.debt 照樣減：安全債 30 扣 9 該是 21，實際 ' + shut.debt);
    /* 減了安全債：那一段不印，帳的最後接那一句（照印過幾次輪：這一局第一次印，是第一句） */
    assert.equal(shutTxt, '資金 -$12M、董事會信心 -3。' + DEBT_QUIET[0], '揭露之前 effect() 的帳該拿掉安全債那一段、最後接第一句');
    assert.equal(openTxt, '資金 -$12M、安全債 -9、董事會信心 -3', '揭露之後 effect() 的帳該照印安全債那一段');
    const handShut = await makeState({ debt: 30 });
    const handWas = { ...handShut };
    handShut.debt += 4;
    handShut.trust -= 2;
    assert.equal(measuredLedger(handShut, ['debt', 'trust'], handWas), '公眾信任 -2', '揭露之前手寫的帳（安全債 +4、信任 -2）該只印信任那一段');

    const only = await makeState({ debt: 30 });
    assert.equal(effect({ debt: 4 })(only, {}), '', '只動安全債的那一行，揭露前整行不印');
    only.log = [];
    effect({ debt: 4, say: true })(only, {});
    assert.deepEqual(only.log, [], '走 say 的那一種也不留空行');
    assert.deepEqual(effect({ debt: 4, after: ['後面那一句'] })(only, {}), ['後面那一句'], '帶 after 的只剩 after');

    const bad = [];
    let checked = 0;
    for (const { where, fx } of SOURCES) {
      if (!fx.decl || !('debt' in fx.decl)) continue;
      checked++;
      const off = await runDeclText(fx, false);
      const on = await runDeclText(fx, true);
      const moved = on.state.debt - 30;
      if (bare(off.state) !== bare(on.state)) bad.push(`${where}：閘門動到了 state`);
      else if (DEBT_CLAIM.test(off.txt)) bad.push(`${where}：揭露頁之前還是印了安全債`);
      else if ((moved <= -1 || round1(moved) > 0) && !DEBT_CLAIM.test(on.txt)) bad.push(`${where}：揭露頁之後也沒印安全債`);
    }
    assert.ok(checked >= 300,`只掃到 ${checked} 則帶安全債的宣告式效果，探針八成壞了`);
    assert.equal(bad.length, 0, report('帶安全債的宣告式效果，閘門關與開跑出來不照規矩（左邊是內容池裡的位置）', bad));
  });
}

/* ── DR9～DR12：那兩句 ── */

test('DR10 那一句照印過幾次輪著印、不抽亂數；沒接的那幾次不算一次', async () => {
  const probe = await makeState({ debt: 30 });
  const got = [];
  for (let k = 0; k < 4; k++) {
    let want;
    let after;
    try {
      seedRng(5);
      want = rand();
      seedRng(5);
      got.push(debtQuiet(probe, 30, 21));
      after = rand();
    } finally { unseedRng(); }
    assert.equal(after, want, `第 ${k + 1} 次接那一句之後，下一個亂數該是 ${want}（沒抽過），實際是 ${after}：接那一句的時候抽了亂數`);
    /* 回空字串的那三種夾在中間：不算一次 */
    debtQuiet(probe, 30, 29.5);
    debtQuiet(probe, 30, 34);
    debtQuiet({ ...probe, riskSeen: true }, 30, 21);
  }
  assert.deepEqual(got, [DEBT_QUIET[0], DEBT_QUIET[1], DEBT_QUIET[0], DEBT_QUIET[1]],
    '揭露前同一局連著減四次安全債，該是第一句、第二句輪著印，實際是：' + got.map((one) => one || '（沒接）').join(' / '));
});

test('DR11 減不到 1、加了安全債、或揭露之後，都不接那一句', async () => {
  const probe = await makeState({ debt: 30 });
  const say = (got) => '，實際接了「' + got + '」';
  let got = debtQuiet(probe, 30, 29.5);
  assert.equal(got, '', '安全債 30 → 29.5（減不到 1）不該接那一句' + say(got));
  got = debtQuiet(probe, 30, 34);
  assert.equal(got, '', '安全債 30 → 34（加了）不該接那一句' + say(got));
  got = debtQuiet({ ...probe, riskSeen: true }, 30, 21);
  assert.equal(got, '', '揭露頁演過之後，安全債 30 → 21 不該接那一句（安全債那一段照印）' + say(got));
});

test('DR12 隔一季減一次安全債（季數奇偶不變）也輪得到兩句', async () => {
  /* 事件的帳兩次、接著對齊研究兩次 */
  const sparse = await makeState({ cap: 30, money: 1e9, alignSeen: true, riskSeen: false, turn: 20 });
  const seq = [];
  for (let k = 0; k < 2; k++) {
    sparse.turn += 2;
    sparse.debt = 30;
    seq.push(effect({ debt: -9 })(sparse, {}));
  }
  sparse.log = [];
  for (let k = 0; k < 2; k++) {
    sparse.turn += 2;
    sparse.debt = 30;
    seedRng(19 + k);
    try { act('align').run(sparse); } finally { unseedRng(); }
  }
  seq.push(...sparse.log.map((line) => strip(line)).filter((line) => quietIn(line)).map((line) => line.trim()));
  assert.deepEqual(seq, [DEBT_QUIET[0], DEBT_QUIET[1], DEBT_QUIET[0], DEBT_QUIET[1]],
    '揭露前隔一季減一次安全債（事件的帳兩次、對齊研究兩次），該是第一句、第二句輪著印，實際結算句接的是：' + seq.join(' / '));
});

/* 字還沒挑定的時候，那兩句先放「（試套 格代號）」這種佔位：格代號帶數字，不帶數那一條不量它 */
const TRIAL = /^（試套 [^）]+）$/;

test('DR9 揭露前接的那兩句：不帶數字、不寫「安全債」、兩句不同', () => {
  assert.equal(DEBT_QUIET.length, 2, 'DEBT_QUIET 該是兩句，實際 ' + DEBT_QUIET.length + ' 句');
  assert.notEqual(DEBT_QUIET[0], DEBT_QUIET[1], '兩句是同一句：輪著印就分不出來');
  for (const line of DEBT_QUIET) {
    assert.ok(typeof line === 'string' && line.length > 0 && line === line.trim(), 'DEBT_QUIET 有一句是空的或頭尾有空白：「' + line + '」');
    if (!TRIAL.test(line)) assert.doesNotMatch(line, /[0-9０-９]/, '那一句帶了數字：' + line);
    assert.ok(!line.includes('安全債'), '那一句寫了「安全債」：' + line);
  }
});

/* ── DR15～DR17：手寫的帳與接法 ── */

/* 經 repriceRun 跑一支手寫的 fx（固定種子）：回來的字（陣列一行一行接起來），去色碼 */
function priced(state, fx, mild) {
  seedRng(13);
  let out;
  try { out = repriceRun(state, () => fx(state, {}), '探針', mild); } finally { unseedRng(); }
  return strip([].concat(out === undefined ? [] : out).map(String).join(NL));
}

test('DR15 手寫的帳自己不接那一句，經結算才接：字串接在最後、陣列另起一行', async () => {
  const hand = await makeState({ debt: 30 });
  const was = { ...hand };
  hand.debt -= 9;
  hand.trust -= 2;
  let got = measuredLedger(hand, ['debt', 'trust'], was);
  assert.equal(got, '公眾信任 -2', '手寫的帳（安全債 -9、信任 -2）自己該只印「公眾信任 -2」、不接那一句，實際是「' + got + '」');
  got = priced(hand, () => '探針：' + measuredLedger(hand, ['debt', 'trust'], was) + '（探針）');
  assert.equal(got, '探針：公眾信任 -2（探針）。' + DEBT_QUIET[0],
    '回傳字串的手寫效果經結算，那一句該接在整段字的最後，實際是「' + got + '」');
  got = priced(hand, () => ['甲行', '算力 +（探針）、' + measuredLedger(hand, ['debt', 'trust'], was)]);
  assert.equal(got, ['甲行', '算力 +（探針）、公眾信任 -2', DEBT_QUIET[1]].join(NL),
    '回傳陣列的手寫效果經結算，那一句該另起一行（同一局第二次是第二句），實際是：' + got.split(NL).join(' / '));
});

test('DR16 宣告式效果的 tail 在那一句前面；減不到 1 不接那一句', async () => {
  let got = effect({ debt: -9, trust: 3, tail: '（探針）' })(await makeState({ debt: 30 }), {});
  assert.equal(got, '公眾信任 +3（探針）。' + FIRST, '帶 tail 的效果（安全債 -9），tail 該在那一句前面，實際是「' + got + '」');
  got = effect({ debt: -0.5, trust: 3 })(await makeState({ debt: 30 }), {});
  assert.equal(got, '公眾信任 +3', '安全債 -0.5（減不到 1）不該接那一句，實際是「' + got + '」');
});

test('DR17 接選項放大的那一段時，不印成「。；」', async () => {
  const bent = bendJoin(effect({ debt: -9, trust: 3 })(await makeState({ debt: 30 }), {}), '公眾信任 +3 → +2');
  assert.ok(!bent.includes('。；') && bent.endsWith('；公眾信任 +3 → +2'), '接選項放大的那一段，該用「；」接、不印成「。；」，實際印成：' + bent);
  assert.equal(bendJoin('公眾信任 +3。那一句。', '公眾信任 +3 → +2'), '公眾信任 +3。那一句；公眾信任 +3 → +2', '左邊結尾的「。」沒拿掉');
  assert.equal(bendJoin('公眾信任 +3', '公眾信任 +3 → +2'), '公眾信任 +3；公眾信任 +3 → +2', '沒有那一句的帳照舊用「；」接');
  assert.equal(bendJoin('', '公眾信任 +3 → +2'), '公眾信任 +3 → +2', '左邊是空的只留右邊');
});

/* ── DR7 ── */

/*
 * 這一條綁著 derive.mjs 的 debtQuietTail 這個名字：那四頁的結算句現在沒有一頁以「。」結尾，造不出這一種頁，
 * 只能直接叫它。其餘的接法（減不到 1 不接、另起一行、先收「。」、揭露後不接）DR5 在那四頁的畫面上量
 */
test('DR7 自己畫頁的字已經以「。」結尾時，接那一句不再多收一個「。」', async () => {
  assert.equal(typeof debtQuietTail, 'function', 'derive.mjs 沒有匯出 debtQuietTail（改了名字的話，這一條跟著改）');
  const got = debtQuietTail(await makeState({}), 'a。', 10, 5);
  assert.ok(typeof got === 'string' && got.startsWith('a。') && DEBT_QUIET.includes(got.slice(2)),
    '揭露前減了 5、字串「a。」已經以「。」結尾：該直接接一句不帶數的交代，實際回 ' + JSON.stringify(got));
});

/* ── DR24：別處記下的那一筆 ── */

test('DR24 別處記下的那一筆，不接到下一次結算的頁上', async () => {
  const left = await makeState({ debt: 30, riskSeen: false });
  const part = debtDropText(30, 20, left);
  assert.equal(part, '', '揭露之前，安全債 30 → 20 的那一段（debtDropText）該是空的，實際是「' + part + '」');
  const page = priced(left, () => '探針那一頁');
  assert.equal(page, '探針那一頁', '別處記下的那一筆不該接到不相干的頁上，實際那一頁是「' + page + '」');
});

/* ── DR18、DR19：行動 ── */

/* 按一次行動（安全債 40、固定種子），回 [去色碼的結算紀錄, 結算句在第幾行] */
async function actLog(id, seen) {
  const state = await makeState({ cap: 30, debt: 40, money: 1e9, alignSeen: true, riskSeen: seen });
  state.log = [];
  seedRng(11);
  try { act(id).run(state); } finally { unseedRng(); }
  const log = state.log.map((line) => strip(line));
  const at = log.findIndex((line) => line.startsWith('▸ '));
  assert.ok(at >= 0, id + '：結算紀錄裡沒有「▸ 」開頭的結算句，探針壞了：' + log.join(' / '));
  return [log, at];
}
/* 結算紀錄裡帶「安全債」的那幾行 */
const debtRows = (log) => log.filter((line) => line.includes('安全債')).join(' / ');

test('DR18 對齊研究：揭露前那一句在結算句的下一行，揭露後照印安全債', async () => {
  const [before, at] = await actLog('align', false);
  assert.equal(debtRows(before), '', '對齊研究的結算紀錄：揭露之前不該有「安全債」，實際印了：' + debtRows(before));
  assert.equal(before[at + 1], '  ' + FIRST, '對齊研究：揭露之前減了安全債，結算句下一行該是那一句，實際是「' + before[at + 1] + '」');
  const [after, at2] = await actLog('align', true);
  assert.ok(!quietIn(after.join(NL)), '對齊研究：揭露之後不該再接那一句，實際紀錄是：' + after.join(' / '));
  assert.match(after[at2], DEBT_CLAIM, '對齊研究：揭露之後結算句該印「安全債 -N」，實際是「' + after[at2] + '」');
});

test('DR19 紅隊演練：揭露前那一句取代原本那一句、同一行，揭露後照印安全債', async () => {
  const [before, at] = await actLog('redteam', false);
  assert.equal(debtRows(before), '', '紅隊演練的結算紀錄：揭露之前不該有「安全債」，實際印了：' + debtRows(before));
  const lead = FIRST.replace(/。$/, '');
  assert.ok(before[at].startsWith('▸ 紅隊演練：' + lead), '紅隊演練：那一句該接在「▸ 紅隊演練：」後面，實際是「' + before[at] + '」');
  assert.ok(!before[at].includes('沒找到新問題') && !before[at].includes('。，'),
    '紅隊演練：那一句該取代「沒找到新問題」、不印成「。，」，實際是「' + before[at] + '」');
  assert.equal(hitsOf(before.join(NL), lead), 1, '紅隊演練：那一句該只出現一次，實際 ' + hitsOf(before.join(NL), lead) + ' 次');
  const [after, at2] = await actLog('redteam', true);
  assert.ok(!quietIn(after.join(NL)), '紅隊演練：揭露之後不該再接那一句，實際紀錄是：' + after.join(' / '));
  assert.match(after[at2], DEBT_CLAIM, '紅隊演練：揭露之後結算句該印「安全債 -N」，實際是「' + after[at2] + '」');
});

/* ── DR23：安全鏈第一階 ── */

/* 安全鏈第一階（那一張表不匯出，走 checkSafetyChain 本人）：時間線最後一筆的註是「名字　→　回來的字」；cut 是安全債減了多少 */
async function chainNote(debt) {
  const state = await makeState({ cap: 12, debt, alignInvest: 4, safetyTech: 0, alignSeen: true, riskSeen: false });
  T.capBegin();
  seedRng(17);
  try { await checkSafetyChain(state); } finally { unseedRng(); T.capEnd(null); }
  assert.equal(state.safetyTech, 1, '安全鏈第一階沒有演到：探針壞了');
  return { note: strip(state.timeline[state.timeline.length - 1].note), cut: debt - state.debt };
}

test('DR23 安全鏈第一階：揭露前減了安全債，時間線那一筆最後接那一句', async () => {
  const { note, cut } = await chainNote(30);
  assert.ok(cut >= 1, '安全鏈第一階這一局揭露前安全債只減了 ' + round1(cut) + '（不到 1，不接那一句），量不到東西：這一條等於沒測');
  assert.ok(note.endsWith(FIRST) && hitsOf(note, FIRST) === 1,
    '安全鏈第一階的時間線：揭露前減了安全債 ' + round1(cut) + '，該以那一句結尾、只接一次，實際是「' + note + '」');
  const none = (await chainNote(0)).note;
  assert.ok(!quietIn(none), '安全鏈第一階的時間線：安全債是 0、沒減，不該接那一句，實際是「' + none + '」');
});

/* ── DR28：選項結算回頭補的那一支 ── */

test('DR28 選項結算回頭補那一支：揭露前結算句與時間線不帶安全債、why 那一行在', async () => {
  const MEND = { id: 'gb2_mend', t: '探針', b: ['探針那一則的內文。'],
    opts: [{ label: '回頭補', tag: '探針那一項。', mark: ['mend'], fx: effect({ debt: -9 }) }] };
  const settled = [];
  for (const seen of [false, true]) {
    const state = await makeState({ cap: 30, debt: 30, alignSeen: true, riskSeen: seen, marks: { mend: 6 } });
    state.log = [];
    seedRng(29);
    try { await pressed('回頭補那一則', () => choiceEvent(state, MEND, null, 'minor'), '1'); } finally { unseedRng(); }
    const log = state.log.map((line) => strip(line));
    const at = log.findIndex((line) => line.startsWith('▸ '));
    /* 前提：回頭補 6 次的側寫把這一筆安全債 -9 放大（memory.mjs 的 weighOutcome）；
       沒彎就沒有 why 那一行，這一條量不到 */
    const landed = round1(state.debt - 30);
    assert.ok(landed < -9, '前提沒成立：回頭補 6 次的側寫沒有把這一筆安全債 -9 放大（落地 ' + landed + '），'
      + '沒彎就沒有 why 那一行（揭露頁' + (seen ? '演過' : '還沒演') + '）：' + log.join(' / '));
    assert.ok(at >= 0 && log.length >= at + 3, '回頭補那一則沒有結算句、結算的那一行與 why 那一行：' + log.join(' / '));
    const note = strip(state.timeline[state.timeline.length - 1].note);
    settled.push({ seen, line: log[at + 1], why: log[at + 2], note });
  }
  const [shut, open] = settled;
  assert.ok(!shut.line.includes('安全債') && !shut.note.includes('安全債'),
    '揭露之前，回頭補那一支的結算句與時間線不該有「安全債」，實際結算句「' + shut.line + '」、時間線「' + shut.note + '」');
  assert.ok(shut.line.includes(FIRST) && !shut.line.includes('。；'),
    '揭露之前，回頭補那一支的結算句該接那一句、不印成「。；」，實際是「' + shut.line + '」');
  assert.ok(shut.why && shut.why === open.why && !shut.why.includes('安全債'),
    '揭露之前，結算句下一行該是跟揭露後同一句的 why「' + open.why + '」，實際是「' + shut.why + '」');
  assert.ok(/安全債 [-−][0-9.]+ → [-−][0-9.]+/.test(open.line), '揭露之後，回頭補那一支的結算句該印「安全債 -N → -M」，實際是「' + open.line + '」');
});

/* ── DR29：儀表板 ── */

/* 在 cols × rows 的終端畫儀表板（含色碼）。畫完還原成 100 × 44 */
function dashAt(cols, rows, state) {
  fixTerm(cols, rows);
  syncW();
  try {
    return { dash: header(state) };
  } finally {
    fixTerm(100, 44);
    syncW();
  }
}

test('DR29 揭露頁演過之前，儀表板上沒有「安全債」三個字', async () => {
  for (const [cols, rows] of [[100, 44], [80, 44]]) {
    for (const [cap, alignSeen, riskSeen] of [[12, false, false], [12, true, false], [25, true, false], [25, true, true], [17, true, true]]) {
      const { dash } = dashAt(cols, rows, await makeState({ cap, alignSeen, riskSeen }));
      const where = `${cols}×${rows} 能力 ${cap}${alignSeen ? '・對齊頁演過' : ''}${riskSeen ? '・揭露頁演過' : ''}`;
      const hit = dash.map((line) => strip(line)).filter((line) => line.includes('安全債'));
      assert.equal(hit.length > 0, riskSeen, where + '：' + (riskSeen
        ? '揭露頁演過了，儀表板該有「安全債」，實際一行都沒有'
        : '揭露頁還沒演，儀表板不該有「安全債」，實際印在：' + hit.map((one) => one.trim()).join(' / ')));
    }
  }
});

/* ── DR38：疫苗那封信 ── */

/* 疫苗那封信（金框 thirtyDays）的結果頁：兩項的結算句都是兩行，第一行是兩項共有的那一行（帶安全債那一筆），第二行是那一項自己的 */
const VACCINE = HISTORICS.find((one) => one.id === 'thirtyDays');

test('DR38 疫苗那封信兩項的結算句：揭露前不帶安全債，揭露後只有第一行帶', async () => {
  assert.ok(VACCINE, '金框裡找不到疫苗那封信（thirtyDays），這一條等於沒測');
  const debt = FIELDS.debt.label;
  for (const revealed of [true, false]) {
    for (const i of [0, 1]) {
      const where = '疫苗那封信第 ' + (i + 1) + ' 項（' + (revealed ? '揭露之後' : '揭露之前') + '）';
      const state = await makeState({ cap: 50, money: 1e6, trust: 50, mood: 50, board: 50, reg: 60, talent: 50, align: 40,
        turn: 20, riskSeen: revealed });
      assert.equal(debtShown(state), revealed, where + '：揭露頁' + (revealed ? '演過' : '還沒演') + '，debtShown 該是 ' + revealed
        + '，實際是 ' + debtShown(state) + '（安全債的閘壞了，或這一局造錯了）');
      let page;
      seedRng(41);
      try { page = decideApply(state, VACCINE, null, '金框', i); } finally { unseedRng(); }
      const fx = page.fx.map((row) => strip(String(row)));
      assert.equal(fx.length, 2, where + '：結算句該是兩行，實際 ' + fx.length + ' 行：' + fx.join(' / '));
      assert.equal(fx[0].includes(debt), revealed,
        where + '：第一行' + (revealed ? '該帶' : '不該帶') + '安全債那一筆，實際是「' + fx[0] + '」');
      assert.ok(!fx[1].includes(debt), where + '：第二行不該帶安全債，實際是「' + fx[1] + '」');
    }
  }
});

/* ── DR35、DR36：發表會那一局 ── */

/* 跑 run()，每一次停在選單上就按 key，收畫面（去色碼） */
async function pages(run, key) {
  T.capBegin();
  let done = false;
  const going = Promise.resolve().then(run).then(() => { done = true; });
  for (let n = 0; n < 300 && !done; n++) {
    await tick();
    if (!done) press(key);
  }
  await going;
  process.stdin.removeAllListeners('keypress');
  return T.capEnd(null).map(strip);
}
/* 發表會那一局：名副其實（能力 85、對手都落後） */
async function stage(over) {
  const one = await makeState({ cap: 85, compute: 120, money: 5e8, turn: 34, align: 85 * 0.86, debt: 20, incidents: 1, ...over });
  for (const rival of one.rivals) rival.cap = 5;
  one.dawn.cap = 5;
  one.log = [];
  return one;
}

test('DR35 按住發表會那一行結算句：揭露前不印安全債、揭露後印', async () => {
  const bad = [];
  for (const seen of [false, true]) {
    const held = await stage({ riskSeen: seen });
    await pages(() => oracleEvent(held), '2');
    const row = held.log.map((line) => strip(line)).find((line) => line.includes('按住了發表會')) || '';
    if (!row) bad.push('按住發表會（揭露頁' + (seen ? '演過' : '沒演過') + '）：沒有那一行結算句，探針壞了');
    else if (row.includes('安全債') !== seen) bad.push('按住發表會（揭露頁' + (seen ? '演過' : '沒演過') + '）：安全債該' + (seen ? '印' : '不印') + '，實際：' + row);
  }
  assert.equal(bad.length, 0, report('按住發表會那一行（揭露前後哪一邊不對、印了什麼）', bad));
});

test('DR36 那句話回來的那一則結算句：揭露前不印安全債、揭露後印', async () => {
  const bad = [];
  for (const seen of [false, true]) {
    const back = await makeState({ debt: 20, riskSeen: seen, alignSeen: true });
    const got = strip(String(CHAIN_FOLLOWUPS_EXTRA.oracle_unmasked.fx(back, {})));
    if (got.includes('安全債') !== seen) bad.push('那句話回來了（揭露頁' + (seen ? '演過' : '沒演過') + '）：安全債該' + (seen ? '印' : '不印') + '，實際：' + got);
  }
  assert.equal(bad.length, 0, report('那句話回來的那一則（揭露前後哪一邊不對、印了什麼）', bad));
});

/* ══ 後半：紅的時候只列清單（掃整場、整池、每一位或每一處） ══ */

/* ── DR1 ── */

/*
 * 行動選單的輪法：季數是 3 的倍數的那一季訓練，其餘的季照種子錯開輪這幾項（INFO 是查看資訊底下每一頁各開一次）。
 * PRESS_FIRST 那幾項前面幾場都還沒按過的，不是訓練的那一季一上選單就先按：一場走到揭露要幾季、那幾季選單上有哪幾項，
 * 跟著別處的規矩變（推進的節奏、公司地位），照輪法等不到那一項，揭露就先來了。MUST 是十六場合起來每一項至少按過一次
 */
const ROTATE = ['招募研究員', '對齊與可解釋性研究', '推出產品', 'INFO', '取得對手的技術情報', '紅隊演練', '募集新一輪資金', '擴建算力叢集'];
const INFO_PAGES = ['對手', '團隊名冊', '發展時間線', '你做過的事', '規則與能力等級表'];
const PRESS_FIRST = ['招募研究員', '取得對手的技術情報', '對齊與可解釋性研究', '推出產品'];
const MUST = ['啟動大規模訓練', ...PRESS_FIRST];
/* 會翻頁的那兩頁：游標停在往後翻那一項就還有下一頁，停在返回就是最後一頁 */
const PAGE_ON = ['下一頁', '更早以前'];
const PAGE_OFF = ['返回', '結束回顧'];

/*
 * 一場：newGame 起、gameLoop 從外面按到風險揭露那一季，揭露頁的 kicker 之後不再收；之後的行動選單按 q、離開遊戲。
 * before 是前面幾場按過的（MUST 那幾項先按的時候看它）
 */
async function oneRun(origin, seed, before) {
  const state = newGame(COMPANY_BY_KEY[origin], DIFFS.normal);
  const kicker = riskRevealPage(state).kicker;
  const hits = [];
  const went = new Set();
  let scanning = true;
  let menus = 0;
  let infoAt = -1;
  let infoLeft = [];
  let flips = 0;
  let seenTurn = -1;
  let n = 0;
  let downs = 0;
  const where = () => origin + ' 種子 ' + seed + ' 第 ' + state.turn + ' 季';
  const next = (frame) => {
    if (scanning) {
      const cut = frame.findIndex((line) => line.includes(kicker));
      const look = cut >= 0 ? frame.slice(0, cut) : frame;
      for (const line of look) if (NUMBERED.test(line)) hits.push(where() + '：印了安全債的數：' + line.trim());
      for (const block of menuBlocks(look)) {
        menus++;
        for (const line of block) if (line.includes('安全債')) hits.push(where() + '：行動選單提了安全債：' + line.trim());
      }
      if (cut >= 0 || state.riskSeen) scanning = false;
    }
    const { rows, tail } = waiting(frame);
    const free = rows.filter((row) => !row.grey);
    const keyOf = (label) => (free.find((row) => row.text.includes(label)) || {}).key;
    const has = (text) => tail.some((line) => line.includes(text));
    if (has('確定要離開嗎？')) return keyOf('離開遊戲');
    const flip = rows.find((row) => PAGE_ON.some((label) => row.text.startsWith(label)));
    const off = rows.find((row) => PAGE_OFF.some((label) => row.text.startsWith(label)));
    if (flip && off) {
      /* 翻到最後一頁再返回（每一頁都畫一次）；翻了 40 頁還沒到底就返回，不卡住 */
      if (flip.cursor && flips < 40) { flips++; return flip.key; }
      flips = 0;
      return off.key;
    }
    if (has(MENU)) {
      if (!scanning) return 'q';
      if (state.turn !== seenTurn) { seenTurn = state.turn; if (state.turn % 3) n++; }
      const first = state.turn % 3 === 0 ? undefined
        : PRESS_FIRST.find((label) => !before.has(label) && !went.has(label) && keyOf(label));
      if (first) { went.add(first); return keyOf(first); }
      const want = state.turn % 3 === 0 ? '啟動大規模訓練' : ROTATE[(n + seed) % ROTATE.length];
      if (want === 'INFO' && infoAt !== state.turn) { infoAt = state.turn; infoLeft = [...INFO_PAGES]; return 'h'; }
      const key = want === 'INFO' ? undefined : keyOf(want);
      if (key) { went.add(want); return key; }
      return keyOf('啟動大規模訓練') || (free[0] || {}).key;
    }
    if (has('研究考據') && has('團隊名冊')) {
      while (infoLeft.length) {
        const page = infoLeft.shift();
        const key = keyOf(page);
        if (key) { went.add(page); return key; }
      }
      return keyOf('返回');
    }
    if (has('這季先不招人')) {
      /* 候選人的效果在游標那一項底下：先往下走一輪把每一位的那一行畫出來，再照種子挑一位 */
      if (downs < rows.length) { downs++; return 'down'; }
      downs = 0;
      const cand = free.filter((row) => !row.text.includes('大量招募') && !row.text.includes('這季先不招人'));
      return (cand[(n + seed) % Math.max(1, cand.length)] || {}).key || keyOf('這季先不招人');
    }
    return (free[0] || rows[0] || {}).key;
  };
  seedRng(seed);
  try { await drive(origin + ' 種子 ' + seed, () => gameLoop(state), next); } finally { unseedRng(); }
  return { state, hits, went, menus };
}

test('DR1 風險揭露之前，整場每一頁都讀不到安全債的數，行動選單也不提安全債', async () => {
  const bad = [];
  const blind = [];
  const went = new Set();
  for (const origin of ORIGINS) {
    for (const seed of [1, 2, 3, 4]) {
      const run = await oneRun(origin, seed, went);
      if (!run.state.riskSeen) {
        blind.push(origin + ' 種子 ' + seed + '：沒走到風險揭露（停在第 ' + run.state.turn + ' 季），這一條等於沒測');
      }
      if (!run.menus) blind.push(origin + ' 種子 ' + seed + '：一份行動選單都沒讀到，這一條等於沒測');
      bad.push(...new Set(run.hits));
      for (const one of run.went) went.add(one);
    }
  }
  for (const one of [...MUST, ...INFO_PAGES]) {
    if (!went.has(one)) blind.push('十六場沒有一場按過「' + one + '」：探針走不到那一頁');
  }
  assert.equal(blind.length, 0,
    report('前提沒成立：探針沒走到揭露、沒讀到選單，或有一項十六場都沒按到，揭露之前那幾頁沒量全', blind));
  assert.equal(bad.length, 0, report('風險揭露之前讀得到安全債（開局、種子、第幾季、哪一種、那一行）', bad));
});

/* ── DR2 ── */

const person = (id) => ({ ...REAL_LEGENDS.find((one) => one.id === id).m });
const plainOf = (item) => strip([item.label, item.hint || '', ...[].concat(item.tag || []), item.reason || ''].join(' '));
const pageText = (page) => strip([page.title, ...[].concat(page.desc || [])].join(' '));
/* 傳奇效果行裡「　每季安全債 −N」那一段（一行最多一段；揭露頁之前那一段拿掉的樣子拿它比） */
const PERK_DEBT = /　每季安全債 [-−][0-9]+/;
/* 效果行畫出來的那幾行（三格縮排，寬 screenW - 6）都在頁上 */
const hasPara = (lines, para) => wrap(para, U.screenW - 6).map((row) => '   ' + row).every((row) => lines.includes(row));
/* 收下那一頁與 perkOf 用同一顆種子：效果行的字一樣 */
const LEGEND_SEED = 23;
/* 一位人物到來：停在抉擇頁就按 1（收下），回傳畫出來的每一行 */
async function arrival(state, legend) {
  seedRng(LEGEND_SEED);
  try { return (await drive('人物到來 ' + legend.id, () => grantLegend(state, legend), () => '1')).lines; } finally { unseedRng(); }
}
/* 那一位的效果直接跑一次：效果行裡帶每季安全債的那一行（去色碼）；沒有回 undefined */
function perkOf(state, fx) {
  seedRng(LEGEND_SEED);
  let lines;
  try { lines = [].concat(fx(state)).map((line) => strip(String(line))); } finally { unseedRng(); }
  return lines.find((line) => PERK_DEBT.test(line));
}

test('DR2 列人物效果的頁（招募選單、名冊頁、主動來信、人物到來），風險揭露之前不列安全債，其餘的字照印', async () => {
  const bad = [];
  /* 招募選單：第 1 階（名單只列四位、照 tier 由高到低，階段高了第 1 階的人排不進去）、公信力夠，候選人裡有 oyelaran */
  const oyelaran = ROSTER.find((one) => one.id === 'oyelaran');
  const hireState = () => makeState({ stage: 1, money: 1e6, trust: 90 });
  const hireOff = hirePage(await hireState());
  if (/安全債/.test(pageText(hireOff))) bad.push('招募選單：揭露前頁首提了安全債：' + pageText(hireOff));
  for (const item of hireOff.items) {
    if (/安全債/.test(plainOf(item))) bad.push('招募選單 ' + item.value + '：揭露前列了安全債：' + plainOf(item));
  }
  const hireOnState = await hireState();
  await reveal(hireOnState, '招募選單');
  const on = hirePage(hireOnState).items.find((item) => item.value === 'oyelaran');
  if (!on) bad.push('招募選單：揭露後候選人裡沒有 oyelaran，這一條等於沒測');
  else if (!SHOWN.test(plainOf(on)) || !plainOf(on).includes(String(oyelaran.debtCut))) bad.push('招募選單 oyelaran：揭露後沒列帶數的安全債：' + plainOf(on));
  /* 名冊頁：研究員 weiss 與顧問 jdean */
  const staff = [{ ...ROSTER.find((one) => one.id === 'weiss') }, person('jdean')];
  const page = {};
  for (const seen of [false, true]) {
    const state = await makeState({});
    if (seen) await reveal(state, '名冊頁');
    state.staff = staff.map((one) => ({ ...one }));
    page[seen] = (await drive('名冊頁', () => rosterScreen(state), () => '1')).lines;
  }
  for (const line of page.false) if (/安全債/.test(line)) bad.push('名冊頁：揭露前列了安全債：' + line.trim());
  for (const one of staff) {
    if (!page.true.some((line) => SHOWN.test(line) && line.includes(String(one.debtCut)))) bad.push('名冊頁 ' + one.id + '：揭露後沒列帶數的安全債');
  }
  /* 主動來信：名冊上的每一位寫信來的那一頁（頁首、收下與婉拒兩項） */
  const letterState = await makeState({ money: 1e6 });
  for (const one of ROSTER) {
    const letter = recruitPage(letterState, one);
    const text = pageText(letter) + ' ' + letter.items.map(plainOf).join(' ');
    if (/安全債/.test(text)) bad.push('主動來信 ' + one.id + '：揭露前提了安全債：' + text);
  }
  /* 人物到來：四個開局 × 每一位（收下之後那一頁的效果行；這個開局有另一版的，畫的是那一版）。彩虹級那一位要兒童腫瘤
     那封信（能力 34 以上）之後兩季才來，揭露頁在能力 20 那一季就演了，玩家走不到揭露前的那一頁，不畫。
     效果行帶「　每季安全債 −N」那一段的：揭露前那一段拿掉、同一行後面的字照接；揭露後那一整行照印 */
  const legends = LEGENDS.filter((one) => !one.always);
  const perks = [];
  for (const origin of ORIGINS) {
    for (const legend of legends) {
      const alt = legend.alt && legend.alt[origin];
      const who = '人物到來 ' + origin + ' ' + legend.id + (alt ? '（這個開局那一版）' : '');
      const perk = perkOf(await makeState({ origin, money: 1e6 }), (alt && alt.fx) || legend.fx);
      const state = await makeState({ origin, money: 1e6 });
      const lines = await arrival(state, legend);
      if (!state.legends[legend.id]) bad.push(who + '：按了收下卻沒有收下，這一條等於沒測');
      for (const line of lines) if (NUMBERED.test(line) || line.includes('每季安全債')) bad.push(who + '：揭露前印了安全債：' + line.trim());
      if (!perk) continue;
      const cut = perk.replace(PERK_DEBT, '');
      if (!hasPara(lines, cut)) bad.push(who + '：揭露前那一段拿掉之後，效果行該是「' + cut + '」，頁上找不到');
      const post = await makeState({ origin, money: 1e6 });
      await reveal(post, who);
      if (!hasPara(await arrival(post, legend), perk)) bad.push(who + '：揭露後收下那一頁少了這一行「' + perk + '」');
      perks.push({ origin, alt: Boolean(alt) });
    }
  }
  /* 該走到的：每一個開局都有人的效果行帶每季安全債，也有用到另一版效果行的 */
  for (const origin of ORIGINS) if (!perks.some((one) => one.origin === origin)) bad.push('人物到來 ' + origin + '：沒有一位的效果行帶每季安全債，這一條等於沒測');
  if (!perks.some((one) => one.alt)) bad.push('人物到來：帶每季安全債的效果行沒有一行是另一版的，這一條等於沒測');
  assert.equal(bad.length, 0, report('列人物效果的頁（哪一頁、哪一位、印了什麼）', bad));
});

/* ── DR3 ── */

test('DR3 行動選單的說明，風險揭露之前不提安全債', async () => {
  const bad = [];
  const DEBTS = [5, 30, 80];
  /* 玩家看到的那一份：名字、說明、底下兩行、灰項理由；四個開局 × 能力 0、10、25 × 安全債低、中、高 */
  for (const origin of ORIGINS) {
    for (const cap of [0, 10, 25]) {
      for (const debt of DEBTS) {
        const state = await makeState({ origin, cap, debt });
        for (const it of actionItems(state)) {
          const text = strip([it.label, it.hint, ...[].concat(it.tag || []), it.reason || ''].join(' '));
          if (/安全債/.test(text)) bad.push(origin + ' 能力 ' + cap + ' 安全債 ' + debt + ' 的「' + strip(it.label) + '」：揭露前提了安全債：' + text);
        }
      }
    }
  }
  /* 說明本身（車庫、能力 25）：hint 是字或 (state) => 字；actionHint 是選單那一列（價碼加說明） */
  const hintOf = (shape, state) => strip(typeof shape.hint === 'function' ? shape.hint(state) : shape.hint);
  const post = await makeState({ cap: 25 });
  await reveal(post, '行動選單');
  const shown = new Set();
  for (const action of ACTIONS) {
    for (const shape of [action, ...(action.second ? [{ ...action, ...action.second }] : [])]) {
      const name = action.id + (shape === action ? '' : '（second）');
      for (const debt of DEBTS) {
        const pre = await makeState({ cap: 25, debt });
        const row = strip(actionHint(shape, pre));
        if (row.includes('安全債')) bad.push('能力 25 安全債 ' + debt + ' 的 ' + name + '：揭露前選單那一列提了安全債：' + row);
      }
      if (hintOf(shape, post).includes('安全債')) shown.add(action.id);
    }
  }
  for (const id of ['train', 'align', 'redteam', 'deploy']) {
    if (!shown.has(id)) bad.push('能力 25 的 ' + id + '：揭露後說明也沒提安全債，這一條等於沒測');
  }
  assert.equal(bad.length, 0, report('行動選單的說明（開局、能力、安全債、哪一項、印了什麼）', bad));
});

/* ── DR4 ── */

const ESP = ACTIONS.find((one) => one.id === 'espionage');
/* 對手能力照 espionage.test.mjs 的 rigged：你 40，對手 40／90／55／12 */
async function stealState() {
  const state = await makeState({ cap: 40, money: 5e4 });
  state.rivals.forEach((rival, i) => { rival.cap = [40, 90, 55, 12][i]; });
  return state;
}
/* 跑一次 run()：回傳去色碼的結算句、這一次曝光了沒有（公眾信任掉了就是曝光那一支）與跑完之後的下一個 rand() */
function steal(state, seed) {
  state.log = [];
  const trust = state.trust;
  seedRng(seed);
  let next;
  try { ESP.run(state); next = rand(); } finally { unseedRng(); }
  return { log: state.log.map((line) => strip(line)), caught: state.trust < trust, next };
}

test('DR4 取得對手技術情報的結算句（含事情曝光那一行），風險揭露之前不印安全債的數', async () => {
  const bad = [];
  const branches = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const got = steal(await stealState(), seed);
    branches.add(got.caught ? '曝光' : '沒曝光');
    for (const line of got.log) if (/安全債/.test(line)) bad.push('種子 ' + seed + '（' + (got.caught ? '曝光' : '沒曝光') + '）揭露前印了：' + line);
  }
  for (const one of ['曝光', '沒曝光']) if (!branches.has(one)) bad.push('十二顆種子都沒走到「' + one + '」那一支，這一條等於沒測');
  const post = await stealState();
  await reveal(post, '取得情報');
  const on = steal(post, 1);
  if (!on.log.some((line) => SHOWN.test(line))) bad.push('揭露後沒印帶數的安全債，這一條等於沒測：' + on.log.join(' ／ '));
  assert.equal(bad.length, 0, report('取得情報的結算句（種子、哪一支、印了什麼）', bad));
});

/* ── DR5 ── */

/* 照種子找第一顆走得進去的（entered(state) 為真就算），最多 80 顆 */
async function firstSeed(place) {
  for (let seed = 1; seed <= 80; seed++) {
    const state = await place.build();
    seedRng(seed);
    try { await place.run(state); } finally { unseedRng(); }
    if (place.entered(state)) return seed;
  }
  return null;
}
/* 同一顆種子揭露前、揭露後各跑一次：回傳畫出來的行（含 state.log）、跑完的 state、揭露那一步改的鍵與下一個 rand() */
async function both(place, seed) {
  const out = {};
  for (const seen of [false, true]) {
    const state = await place.build();
    const revealed = seen ? await reveal(state, place.where) : [];
    state.log = [];
    let lines;
    let next;
    seedRng(seed);
    try { lines = await place.run(state); next = rand(); } finally { unseedRng(); }
    out[seen] = { state, revealed, text: [...lines, ...state.log.map((line) => strip(line))].join('\n'), next };
  }
  return out;
}
/* 按選單上 label 那一項的數字鍵 */
const keyFor = (label) => (frame) => (waiting(frame).rows.find((row) => row.text.includes(label)) || {}).key;

/* alone：那一頁的結算句是好幾行，那一句自己一行；其餘的是一行字，那一句接在同一行、前面先收「。」 */
const PLACES = [
  { where: '有人替你擋了一次（economy.mjs 的 graceSave）', alone: true,
    build: (debt = 30) => makeState({ cap: 40, debt }).then((state) => { state.graceShield = true; state.risk = 100; return state; }),
    run: async (state) => (await drive('graceSave', () => rollPlayerIncident(state), () => '1')).rest,
    entered: (state) => state.graceShield === false },
  /* 對方那一份只在公約還在的時候演：簽約中（united）才走得進去 */
  { where: '你停了（accord.mjs 的 stopSelf）', alone: true,
    build: (debt = 30) => makeState({ cap: 40, debt }).then((state) => Object.assign(state, { united: true, selfHalt: true })),
    run: async (state) => {
      const label = selfAskPage(state).items.find((it) => it.value === 'stop').label;
      return (await drive('stopSelf', () => selfHaltEvent(state), keyFor(label))).rest;
    },
    entered: (state) => state.selfAsked !== undefined },
  ...['full', 'gated'].map((value) => ({ where: '開源提案（opensource.mjs，' + value + '）', alone: false,
    build: (debt = 30) => makeState({ cap: 40, turn: 20, debt, money: 1e6 }).then((state) => { state.osCd = 0; return state; }),
    run: async (state) => {
      const label = openSourcePage(state, (state.osCount || 0) + 1).items.find((it) => it.value === value).label;
      return (await drive('開源提案 ' + value, () => openSourceEvent(state), keyFor(label))).rest;
    },
    entered: (state) => (state.osPicks || []).length > 0 })),
];
/* 減不到 1 的那一局：安全債只剩這麼多，那四處各減一筆都減不到 1（三處減到 0、你停了那一頁乘 0.7） */
const TINY = 0.5;

test('DR5 自己畫頁的四處，揭露前減了 1 以上才接上不帶數的交代、接法不亂，揭露後照印數', async () => {
  const bad = [];
  for (const place of PLACES) {
    const seed = await firstSeed(place);
    if (seed === null) { bad.push(place.where + '：八十顆種子都沒走進去，這一條等於沒測'); continue; }
    const got = await both(place, seed);
    const off = got.false.text;
    const on = got.true.text;
    const at = place.where + '（種子 ' + seed + '）';
    if (got.false.state.debt > 29) bad.push(at + '：這一筆沒減安全債（還是 ' + got.false.state.debt + '），這一條等於沒測');
    /* 沒接的時候印揭露前那一份跟揭露後不同的行：結算句就在那幾行裡 */
    const onLines = new Set(on.split('\n'));
    const differ = off.split('\n').filter((one) => one.trim() && !onLines.has(one)).map((one) => one.trim());
    const quiet = quietIn(off);
    if (!quiet) bad.push(at + '：揭露前減了安全債，畫面上不帶數的交代兩句都沒有；揭露前那一份跟揭露後不同的行：' + (differ.join(' ／ ') || '（沒有）'));
    else {
      /* 接在哪裡：好幾行的那兩頁自己一行；一行字的那兩頁接在同一行、前面是「。」 */
      const row = off.split('\n').find((one) => one.includes(quiet));
      if (place.alone && row.trim() !== quiet) bad.push(at + '：那一句該自己一行，實際那一行是「' + row.trim() + '」');
      if (!place.alone && (row.trim() === quiet || !row.includes('。' + quiet))) bad.push(at + '：那一句該接在同一行、前面先收「。」，實際那一行是「' + row.trim() + '」');
    }
    const twice = off.split('\n').find((one) => one.includes('。。'));
    if (twice) bad.push(at + '：揭露前印成了「。。」：' + twice.trim());
    const numbered = off.split('\n').find((one) => NUMBERED.test(one));
    if (numbered) bad.push(at + '：揭露前印了安全債的數：' + numbered.trim());
    if (quietIn(on)) bad.push(at + '：揭露後還接了不帶數的交代：' + quietIn(on));
    if (!on.split('\n').some((one) => SHOWN.test(one))) bad.push(at + '：揭露後沒印帶數的安全債，這一條等於沒測');
    /* 減不到 1：揭露前也不接 */
    const tiny = { ...place, build: () => place.build(TINY) };
    const small = await both(tiny, await firstSeed(tiny) ?? seed);
    const left = small.false.state.debt;
    if (!(left < TINY)) bad.push(at + '：安全債 ' + TINY + ' 的那一局這一筆沒減（還是 ' + left + '），這一條等於沒測');
    if (quietIn(small.false.text)) bad.push(at + '：安全債 ' + TINY + ' → ' + left + '（減不到 1），揭露前不該接那一句，實際接了「' + quietIn(small.false.text) + '」');
  }
  assert.equal(bad.length, 0, report('自己畫頁的結算句（哪一處、哪一樣不對）', bad));
});

/* ── DR6 ── */

/*
 * 畫面用的欄位：結算句、新聞、時間線。另外只在一邊長出來的欄位不比 —— 揭露前接那一句時記輪到哪一句的計數只在那一邊有，
 * 比它就綁住了欄位的名字；兩邊都有的欄位一個一個比
 */
const SCREEN_ONLY = ['log', 'news', 'timeline'];

test('DR6 不印的只有字：揭露頁演過與沒演過，同一顆種子跑完的數值與下一個亂數都相同', async () => {
  const bad = [];
  const runs = [];
  for (let seed = 1; seed <= 4; seed++) {
    const off = await stealState();
    const onState = await stealState();
    const revealed = await reveal(onState, '取得情報');
    const pre = steal(off, seed);
    const post = steal(onState, seed);
    runs.push({ at: '取得情報（種子 ' + seed + '，' + (pre.caught ? '曝光' : '沒曝光') + '）', off, on: onState, revealed, next: [pre.next, post.next] });
  }
  for (const place of PLACES) {
    const seed = await firstSeed(place);
    if (seed === null) { bad.push(place.where + '：八十顆種子都沒走進去，這一條等於沒測'); continue; }
    const got = await both(place, seed);
    runs.push({ at: place.where + '（種子 ' + seed + '）', off: got.false.state, on: got.true.state, revealed: got.true.revealed, next: [got.false.next, got.true.next] });
  }
  for (const run of runs) {
    const skip = new Set([...SCREEN_ONLY, ...run.revealed]);
    const off = copyOf(run.off);
    const on = copyOf(run.on);
    const keys = diffKeys(off, on).filter((key) => !skip.has(key) && key in off && key in on);
    if (keys.length) bad.push(run.at + '：兩邊跑完的數值不同：' + keys.map((key) => key + ' ' + JSON.stringify(run.off[key]) + ' ／ ' + JSON.stringify(run.on[key])).join('、'));
    if (run.next[0] !== run.next[1]) bad.push(run.at + '：兩邊跑完之後的下一個 rand() 不同（亂數多抽或少抽了）：' + run.next[0] + ' ／ ' + run.next[1]);
  }
  assert.equal(bad.length, 0, report('揭露頁演過與沒演過跑出來不一樣（哪一處、哪一樣）', bad));
});

/* ── DR8 ── */

/*
 * src/ 每一處會在揭露前「記一筆、等人接那一句」的呼叫：debtDropText 帶第三個引數（state），或 measuredLedger 的欄位清單
 * 直接寫著 'debt'。揭露前它們印空字串、記一筆；那一句由跑完的人接：
 *   內容的 fx  物件的 fx 屬性（「fx: …」「fx(…) {」「.fx = …」；一層一層往外找，有一層是就算）：事件、金框、傳奇、
 *              安全鏈的效果，遊戲照 repriceRun 跑、跑完接。名字叫 fx 的變數或 function 宣告不算
 *   自己接      包住它的那一個函式裡呼叫了 debtQuietTail 或 debtQuiet（自己畫頁的四處、對齊研究、紅隊演練）
 *   AFTER       底下這幾個函式：揭露之後才演（揭露頁在能力到 L2 的那一季演，loop.mjs 每一季的揭露檢查排在它們前面），
 *               或只加安全債（揭露前沒有那一句要接）。每一筆都要真的對到一處，函式改了名或拿掉了，名單跟著改；
 *               名單寫的理由 DR37 在揭露前的局核
 * 掃法：tools/classify.mjs 挖掉字串、註解與正規表示式之後在骨架上配括號，找包住呼叫的函式（function 宣告、方法、箭頭）。
 * 讀不出來的（多一處這樣寫、又沒人接，這一條不紅）：
 *   measuredLedger 的欄位寫成 Object.keys(…)，或先放進一個變數再傳：看不出裡面有沒有安全債
 *   debtDropText 換一個名字再叫，或包一層、欄位從外面傳進去：呼叫的名字或欄位不在這裡
 *   包住它的函式呼叫了 debtQuietTail 卻丟掉回傳，或在別的分支叫過 debtQuiet：只看那個函式裡有沒有呼叫，不看接在哪一筆上
 */
/* later：揭露之後才演；open 把能力以外的門檻都打開（DR37 用：能力一到就演得到） */
const AFTER = [
  { file: 'historics/historics-1.mjs', fn: 'opaquePlanEvent', why: '能力 54 以上才演', later: true,
    open: (state) => { state.seen.opaquePlanSeed = 1; state.compute = 200; } },
  { file: 'historics/historics-1.mjs', fn: 'dawnContactEvent', why: '能力 50 以上才演', later: true,
    open: (state) => { state.seen.dawnContactSeed = 1; state.dawn.revealed = true; } },
  { file: 'storylines/oracle.mjs', fn: 'oracleEvent', why: '能力 55 以上才演', later: true,
    open: (state) => { state.oracleCd = 0; } },
  { file: 'storylines/reid.mjs', fn: 'checkLegend', why: '能力 28 以上才演（reidReady）', later: true,
    open: (state) => { state.coverups = 0; state.sins = 0; state.openReports = 6; state.lostStaff = []; } },
  { file: 'storylines/stargate.mjs', fn: 'stargateOffer', why: '只加安全債', later: false, open: () => {} },
  { file: 'storylines/stargate.mjs', fn: 'stargatePhase2', why: '只加安全債', later: false,
    open: (state) => { state.stargate = true; state.stage = 4; state.money = 1e12; } },
];
const OPEN = '([{';
const CLOSE = ')]}';
const BLOCK = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const isIdent = (ch) => /[A-Za-z0-9_$]/.test(ch || '');
/* 從 at 往前跳過空白 */
function back(code, at) { let i = at; while (i >= 0 && /\s/.test(code[i])) i--; return i; }
/* 收括號 → 對應的開括號；開括號 → 對應的收括號 */
function openOf(code, at) {
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    if (CLOSE.includes(code[i])) depth++;
    else if (OPEN.includes(code[i]) && !--depth) return i;
  }
  return -1;
}
function closeOf(code, at) {
  let depth = 0;
  for (let i = at; i < code.length; i++) {
    if (OPEN.includes(code[i])) depth++;
    else if (CLOSE.includes(code[i]) && !--depth) return i;
  }
  return code.length;
}
/* 結束在 end 的識別字 */
function wordBefore(code, end) { let i = end; while (i >= 0 && isIdent(code[i])) i--; return code.slice(i + 1, end + 1); }
/*
 * 函式運算式前面的名字：{ name, prop }。「名:」與「.名 =」是物件的屬性（prop 為真），「名 =」是變數；
 * 中間可以有 async；拿不到 name 是空字串
 */
function nameBefore(code, q) {
  let p = q;
  if (wordBefore(code, p) === 'async') p = back(code, p - 5);
  if (code[p] === ':') return { name: wordBefore(code, back(code, p - 1)), prop: true };
  if (code[p] === '=' && code[p - 1] !== '=' && code[p - 1] !== '!') {
    const end = back(code, p - 1);
    const name = wordBefore(code, end);
    return { name, prop: code[back(code, end - name.length)] === '.' };
  }
  return { name: '', prop: false };
}
/* 箭頭函式：eq 是「=>」的 = 的位置；回傳 { name, prop, body: [從, 到) } */
function arrowAt(code, eq) {
  const p = back(code, eq - 1);
  const start = code[p] === ')' ? openOf(code, p) : p - wordBefore(code, p).length + 1;
  let b = eq + 2;
  while (b < code.length && /\s/.test(code[b])) b++;
  if (code[b] === '{') return { ...nameBefore(code, back(code, start - 1)), body: [b, closeOf(code, b)] };
  let depth = 0;
  let end = b;
  for (; end < code.length; end++) {
    if (OPEN.includes(code[end])) depth++;
    else if (CLOSE.includes(code[end])) { if (!depth) break; depth--; } else if ((code[end] === ',' || code[end] === ';') && !depth) break;
  }
  return { ...nameBefore(code, back(code, start - 1)), body: [b, end] };
}
/* 包住 at 的每一層函式，由內往外：{ name, prop, body }。「function 名(」是宣告（prop 為假），「名(…) {」是物件的方法 */
function functionsAround(code, at) {
  const out = [];
  let depth = 0;
  let sibling = false;
  for (let i = at - 1; i >= 0; i--) {
    const ch = code[i];
    if (CLOSE.includes(ch)) { depth++; continue; }
    if (OPEN.includes(ch)) {
      if (depth) { depth--; continue; }
      sibling = false;
      if (ch !== '{') continue;
      const p = back(code, i - 1);
      if (p >= 1 && code[p] === '>' && code[p - 1] === '=') continue;
      if (code[p] !== ')') continue;
      const q = back(code, openOf(code, p) - 1);
      const word = wordBefore(code, q);
      if (!word || BLOCK.has(word)) continue;
      const body = [i, closeOf(code, i)];
      if (word === 'function') out.push({ ...nameBefore(code, back(code, q - word.length)), body });
      else out.push({ name: word, prop: wordBefore(code, back(code, q - word.length)) !== 'function', body });
      continue;
    }
    if (depth) continue;
    if (ch === ',' || ch === ';') sibling = true;
    else if (ch === '>' && code[i - 1] === '=' && !sibling) { out.push(arrowAt(code, i - 1)); i--; }
  }
  return out;
}
/* 一支檔裡每一處會記一筆的呼叫：{ line, call, fns } */
function noteSites(src) {
  const { code } = classify(src);
  const out = [];
  for (const [call, wants] of [['debtDropText', (args) => args.length >= 3], ['measuredLedger', (args) => /'debt'/.test(args[1] || '')]]) {
    for (const m of code.matchAll(new RegExp('(?<![A-Za-z0-9_$.])' + call + '\\s*\\(', 'g'))) {
      if (wordBefore(code, back(code, m.index - 1)) === 'function') continue;
      const open = m.index + m[0].length - 1;
      const close = closeOf(code, open);
      const args = [];
      let from = open + 1;
      let depth = 0;
      for (let i = open + 1; i < close; i++) {
        if (OPEN.includes(code[i])) depth++;
        else if (CLOSE.includes(code[i])) depth--;
        else if (code[i] === ',' && !depth) { args.push(src.slice(from, i)); from = i + 1; }
      }
      if (code.slice(from, close).trim()) args.push(src.slice(from, close));
      if (!wants(args)) continue;
      const fns = functionsAround(code, m.index).map((fn) => ({ ...fn, own: /\b(?:debtQuietTail|debtQuiet)\s*\(/.test(code.slice(...fn.body)) }));
      out.push({ line: src.slice(0, m.index).split(NL).length, call, fns });
    }
  }
  return out;
}

test('DR8 src/ 裡帶 state 記安全債那一筆的呼叫，都有人接那一句不帶數的交代', () => {
  const bad = [];
  const used = new Set();
  let fx = 0;
  let own = 0;
  for (const file of srcFiles()) {
    for (const site of noteSites(fs.readFileSync(path.join(SRC_DIR, file), 'utf8'))) {
      const at = 'src/' + file + ':' + site.line + '  ' + site.call;
      if (site.fns.some((fn) => fn.name === 'fx' && fn.prop)) { fx++; continue; }
      if (site.fns.length && site.fns[0].own) { own++; continue; }
      const name = site.fns.length ? site.fns[site.fns.length - 1].name : '';
      const pass = AFTER.find((one) => one.file === file && site.fns.some((fn) => fn.name === one.fn));
      if (pass) { used.add(pass.file + ' ' + pass.fn); continue; }
      bad.push(at + '（在 ' + (name || '頂層') + ' 裡）：不在內容的 fx 裡、包住它的函式也沒呼叫 debtQuietTail 或 debtQuiet；'
        + '揭露前這一筆減了安全債，畫面上那一句沒人接');
    }
  }
  for (const one of AFTER) {
    if (!used.has(one.file + ' ' + one.fn)) bad.push('AFTER 的 src/' + one.file + ' 的 ' + one.fn + '（' + one.why + '）沒有對到任何一處：函式改了名或那一處拿掉了，名單跟著改');
  }
  /* 探針：比對到的太少，多半是掃法壞了，或 debtQuietTail／debtQuiet 改了名字；沒比對到有人接的每一處照樣列出來 */
  assert.ok(fx >= 20 && own >= 5, '寫在內容的 fx 裡的只比對到 ' + fx + ' 處、自己接的 ' + own + ' 處（該各有 20、5 處以上）：'
    + '掃法八成壞了，或 debtQuietTail、debtQuiet 改了名字。' + (bad.length ? NL + report('沒比對到有人接的', bad) : ''));
  assert.equal(bad.length, 0, report('會記一筆、卻沒人接那一句的呼叫（檔:行、哪一支、在哪一個函式裡）', bad));
});

/* ── DR37：AFTER 那幾筆的理由 ── */

/* 揭露之前能力最高到哪裡：揭露頁在能力到 L2（20）那一季演 */
const PRE_CAP = 19.9;
/* 不等計時器：那幾筆停在選單上之前不暫停（setNoPause） */
const soon = () => new Promise((done) => setImmediate(done));
/* 跑一筆 AFTER 的函式，停在選單上就按 key：回 { stops: 停了幾次, cut: 安全債減了多少, debt: 「跑之前 → 跑之後」 } */
async function afterRun(label, fn, state, key) {
  const before = state.debt;
  let stops = 0;
  let done = false;
  let error;
  T.capBegin();
  const run = Promise.resolve().then(() => fn(state)).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let n = 0; n < 400 && !done; n++) {
      await soon();
      if (!done && listening()) { stops++; press(key); }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  assert.ok(done, label + '：按了 400 次還沒返回');
  await run;
  assert.equal(error, undefined, label + '：丟錯了\n' + String(error && error.stack));
  return { stops, cut: before - state.debt, debt: round1(before) + ' → ' + round1(state.debt) };
}

test('DR37 揭露之後才演的那幾筆揭露前叫了也不演，只加安全債的那兩筆揭露前不減', async () => {
  const bad = [];
  for (const one of AFTER) {
    const who = 'src/' + one.file + ' 的 ' + one.fn + '（' + one.why + '）';
    const fn = (await load(one.file))[one.fn];
    if (typeof fn !== 'function') { bad.push(who + '：沒有匯出這一支，名單跟著改'); continue; }
    /* 能力以外的門檻都打開：季數、資金、對手落後、曙光的能力，加上那一筆自己的 */
    const build = async (cap, riskSeen) => {
      const state = await makeState({ cap, riskSeen, alignSeen: true, turn: 40, debt: 30, money: 1e9 });
      for (const rival of state.rivals) rival.cap = 5;
      state.dawn.cap = 40;
      one.open(state);
      return state;
    };
    if (!one.later) {
      for (const key of ['1', '2']) {
        const got = await afterRun(who, fn, await build(PRE_CAP, false), key);
        if (!got.stops) bad.push(who + '：能力 ' + PRE_CAP + ' 的局叫了卻沒演，這一條等於沒測');
        if (got.cut > 0) bad.push(who + '：揭露之前按第 ' + key + ' 項，安全債 ' + got.debt + '，名單卻寫它只加安全債');
      }
      continue;
    }
    if (riskShown(await build(PRE_CAP, false))) {
      bad.push(who + '：能力 ' + PRE_CAP + '、揭露頁沒演過的局，riskShown 卻是真（揭露頁那一級改了，PRE_CAP 跟著改；或 riskShown 壞了）：'
        + '量不到揭露之前，這一條等於沒測');
      continue;
    }
    let shown = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const pre = await build(PRE_CAP, false);
      seedRng(seed);
      let got;
      try { got = await afterRun(who, fn, pre, '1'); } finally { unseedRng(); }
      if (got.stops || got.cut > 0) {
        bad.push(who + '：揭露之前（能力 ' + PRE_CAP + '、種子 ' + seed + '）就演了：停在選單上 ' + got.stops + ' 次、安全債 ' + got.debt);
      }
      seedRng(seed);
      try { if ((await afterRun(who, fn, await build(60, true), '1')).stops) shown++; } finally { unseedRng(); }
    }
    if (!shown) bad.push(who + '：能力 60、揭露過的局八顆種子都沒演，能力以外還有門檻關著，這一條等於沒測');
  }
  assert.equal(bad.length, 0, report('AFTER 那幾筆在揭露之前的局（哪一筆、能力與種子、演了什麼）', bad));
});

/* ── DR13、DR14：宣告式效果整池 ── */

/* 跑一支宣告式效果；安全債的閘由 seen 決定。固定種子，兩次跑的是同一串亂數；每一次都是新的一局（印的是第一句） */
async function runDecl(fx, seen) {
  const state = await makeState({ cap: 50, money: 5e4, trust: 60, reg: 45, debt: 30, talent: 40, align: 45,
                                  alignSeen: true, riskSeen: seen });
  state.log = [];
  seedRng(7);
  let ret;
  try { ret = fx(state, {}); } finally { unseedRng(); }
  const lines = Array.isArray(ret) ? ret : [typeof ret === 'string' ? ret : ''];
  return { state, lines: [...lines, ...state.log].map((line) => strip(String(line))) };
}
/* 帶安全債的宣告式效果，揭露前後各跑一次；兩條共用第一次的結果（唯讀） */
let pool;
async function declPool() {
  if (pool) return pool;
  const runs = [];
  for (const { where, fx } of SOURCES) {
    if (!fx.decl || !('debt' in fx.decl)) continue;
    const off = await runDecl(fx, false);
    const on = await runDecl(fx, true);
    runs.push({ where, off, on, dropped: Boolean(debtDropText(30, on.state.debt)) });
  }
  pool = runs;
  return runs;
}

test('DR13 整池宣告式效果，揭露前：減了 1 以上的結算句最後接那一句、不印安全債', async () => {
  const runs = await declPool();
  const bad = [];
  for (const { where, off, dropped } of runs) {
    const text = off.lines.join(NL);
    if (dropped && (hitsOf(text, FIRST) !== 1 || !off.lines.some((line) => line.endsWith(FIRST)))) {
      bad.push(`${where}：減了安全債，結算句最後不是那一句：${off.lines.join(' / ')}`);
    }
    if (!dropped && quietIn(text)) bad.push(`${where}：沒減、或減不到 1，也印了那一句：${off.lines.join(' / ')}`);
    if (DEBT_CLAIM.test(text)) bad.push(`${where}：揭露之前印了安全債：${off.lines.join(' / ')}`);
  }
  assert.ok(runs.length >= 300, `只掃到 ${runs.length} 則帶安全債的宣告式效果（該有 300 則以上），探針八成壞了`);
  assert.ok(runs.filter((one) => one.dropped).length >= 30, '減了安全債的宣告式效果不到 30 則，探針八成壞了');
  assert.equal(bad.length, 0, report('揭露前的結算句不照規矩（左邊是內容池裡的位置）', bad));
});

test('DR14 整池宣告式效果，揭露後：不接那一句、安全債那一段照印', async () => {
  const runs = await declPool();
  const bad = [];
  for (const { where, on, dropped } of runs) {
    if (quietIn(on.lines.join(NL))) bad.push(`${where}：揭露之後還印那一句：${on.lines.join(' / ')}`);
    if (dropped && !DEBT_CLAIM.test(on.lines.join(NL))) bad.push(`${where}：揭露之後安全債那一段沒印：${on.lines.join(' / ')}`);
  }
  assert.ok(runs.length >= 300, `只掃到 ${runs.length} 則帶安全債的宣告式效果（該有 300 則以上），探針八成壞了`);
  assert.equal(bad.length, 0, report('揭露後的結算句不照規矩（左邊是內容池裡的位置）', bad));
});

/* ── DR20：揭露前走得到、經過結算的手寫效果 ── */

/* 手寫效果的局：信任、民意、監管、董事會、人才都在中段，掩蓋與爭議都有（傳奇與真人的效果讀它們） */
const handState = (riskSeen, debt = 30) => makeState({ cap: 12, alignSeen: true, riskSeen, trust: 62, mood: 48, reg: 44,
  board: 55, talent: 70, debt, coverups: 2, sins: 3 });
/* 經 repriceRun 跑一支手寫的 fx（固定種子）：回來的字與同一筆寫進結算紀錄的行，都去色碼、一行一行接起來 */
function handRun(state, fx) {
  state.log = [];
  seedRng(7);
  let out;
  try { out = repriceRun(state, () => fx(state, {}), '探針'); } finally { unseedRng(); }
  if (out && typeof out.then === 'function') return { async: true };
  return { said: strip([].concat(out === undefined ? [] : out).map(String).join(NL)), log: state.log.map((line) => strip(String(line))).join(NL) };
}
/* 每季的被動「每季安全債 −N」寫的是之後每一季，不是這一筆的帳；揭露前那一段由收下那一頁拿掉（DR2），這裡不算 */
const PER_SEASON = /每季安全債 [-−][0-9]+/g;
const flat = (text) => text.split(NL).join(' / ');
/* 該走到的：這幾位的效果揭露前減得到安全債（傳奇兩位、真人兩位、評估工具那一則的自建盲測），整池掃過時都要是「減了」的那一種 */
const HAND_REACH = [
  ['Halvorsen', LEGENDS_EXTRA.find((one) => one.id === 'halvorsen').fx],
  ['Sokolov', LEGENDS_EXTRA.find((one) => one.id === 'sokolov').fx],
  ['Dean', REAL_LEGENDS.find((one) => one.id === 'jdean').fx],
  ['Sanjay', DEAN_FOLLOWUPS.dean_sanjay.fx],
  ['評估工具那一則的自建盲測', GIFT_CHAINS.find((one) => one.id === 'gift_evaltool').opts.find((opt) => opt.good).fx],
];

test('DR20 內容池裡每一支手寫的效果，揭露前減了安全債：結算句最後接那一句、不帶數', async () => {
  const bad = [];
  const cut = new Set();
  let hand = 0;
  for (const { where, fx } of SOURCES) {
    if (fx.decl) continue;
    hand++;
    const state = await handState(false);
    const pre = handRun(state, fx);
    if (pre.async) { bad.push(where + '：回傳的是 Promise，這一條量不到它'); continue; }
    const text = pre.said + NL + pre.log;
    const dropped = 30 - state.debt;
    if (dropped < 1) {
      if (quietIn(text)) bad.push(where + '：安全債沒減、或減不到 1，也接了那一句：' + flat(text));
      continue;
    }
    cut.add(fx);
    if (!pre.said.endsWith(FIRST) || hitsOf(text, FIRST) !== 1) {
      bad.push(where + '：揭露前減了安全債 ' + round1(dropped) + '，結算句最後該接那一句、只接一次，實際是：' + flat(text));
    }
    const numbered = text.replace(PER_SEASON, '').split(NL).find((line) => NUMBERED.test(line));
    if (numbered) bad.push(where + '：揭露前印了安全債的數：' + numbered.trim());
    /* 同一局接著跑一筆沒減的；新的一局安全債 0；揭露之後：三種都不接，揭露之後安全債那一段照印 */
    state.debt = 0;
    const again = handRun(state, fx);
    if (quietIn(again.said + again.log)) bad.push(where + '：同一局接著跑一筆沒減的，把前一筆那一句帶過來了：' + flat(again.said));
    const zero = handRun(await handState(false, 0), fx);
    if (quietIn(zero.said + zero.log)) bad.push(where + '：安全債是 0、沒減，也接了那一句：' + flat(zero.said));
    const post = handRun(await handState(true), fx);
    if (quietIn(post.said + post.log)) bad.push(where + '：揭露之後還接那一句：' + flat(post.said));
    if (!SHOWN.test((post.said + NL + post.log).replace(PER_SEASON, ''))) bad.push(where + '：揭露之後安全債那一段沒印：' + flat(post.said));
  }
  for (const [who, fx] of HAND_REACH) if (!cut.has(fx)) bad.push(who + '：揭露前跑了沒減安全債 1 以上，量不到它，這一條等於沒測');
  assert.ok(hand >= 100 && cut.size >= 15, '手寫的效果只掃到 ' + hand + ' 支、揭露前減了安全債的 ' + cut.size + ' 支（該各有 100、15 以上），探針八成壞了');
  assert.equal(bad.length, 0, report('手寫效果揭露前後的結算句（左邊是內容池裡的位置）', bad));
});
