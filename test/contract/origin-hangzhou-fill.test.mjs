import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, fixTerm, makeState, report, srcFiles } from '../helpers.mjs';

/*
 * 開源那一格（key hangzhou）補上的字接的線：公司地位七階的名字、升階那一頁、開源提案頁的通用字、
 * 灰項的行內理由、擴建算力叢集的說明、結算頁的頁首、共管那一條線，與這一格讀不到的通用句補上的那幾格。
 * 這一格讀到的字寫的是這一格：不讀共用那一份、不提這一格沒有的東西；另外三格照舊。
 *
 *   F1 名字          STAGE_NAMES.hangzhou 逐字是那七個、表沒有原型；stageName 對查不到的開局回 STAGES 的名字
 *   F2 讀名字的地方  src/ 除了 core/tables.mjs 沒有一處讀 STAGES 的 n；這一格階 0~6 的兩種標題列帶這一組，車庫帶共用那一組
 *   F3 升階頁        stagePage：這一格標題是名字、內文讀 STAGE_BODY，STAGE_NAMES 查不到的開局照 STAGE_EVENTS，
 *                    台北標題是台北那一組名字、內文讀 STAGE_BODY 台北那一組（讀季的那幾句照 stageBody 換）；checkStage 真的畫出來、
 *                    時間線記這一格的名字，數值變化跟車庫逐欄相同
 *   F4 寬度與折行    44 欄：任兩階的 kicker、名字標題、兩種標題列、行動選單地位那一行放得下；新寫的段落 38 欄折完末行
 *                    至少三個字、screenW 44~96 不切開英數（開源提案的事實行三支都量）
 *   F5 開源提案頁    標題、內文、事實行、回聲行沒有佔位、四個開局逐字相同（這一格只多 OS_EXTRA 那一段）；
 *                    事實行帶上一代能力與世界排名，領先那一支帶最強那一家、領先幾點與黃字
 *   F6 灰項理由      這一格每一個灰項一句：不是預設句、一行、61 欄以內、不重複那一項的說明；同一頁各不相同；
 *                    查不到理由的開局（國防部）印同一個預設句；台北的偷情報印自己那一句（barredWhy.taipei）
 *   F7 算力說明      這一格在能力 0~90 讀自己那一條（十層、一級一層）；車庫四種旗標讀的子梯子照舊
 *   F8 結算頁頁首    四個開局同一句、沒有佔位、44 欄放得下
 *   F9 共管那一條線  畫出來的五頁一池（talkDefense、批准程序那一場、talkLeak、pactDomestic 的內文與三項、批准程序停滯那一池）
 *                    不寫聽證、要求舉行、我不投票這幾種別處的程序；pactDomestic 第一項的名字是這一格自己那一版、不寫作證
 *   F10 沒有園區     這一格沒有園區：業界動態房租那一則、冷卻水第一項的名字、融合併網那一頁與它的時間線都讀不到園區
 *
 * F2、F3、F4 量這一組名字的探針都答過開源提案（osPicks 有一筆）：第 2 階還沒答過時的名字由 origin-words.test.mjs 的 H8 檢查。
 * F9、F10 只看那幾個詞在不在，不比字面；考據行不算（那是現實的軍控史，不是這一格的程序）。F10 的融合併網那一頁量的是
 * 那一則寫的資料（kicker、標題、內文），不量畫出來的那一頁（帶 again 的那一支畫的是 again 的 kicker 與標題）；時間線那一筆
 * 照 origin-words.test.mjs 的 IGNITION_TL 那一種造法：真的跑一次 checkHistorics（名單只有它、條件與機率換成一定成立）收下來，
 * 那一次畫的頁用 draw() 收走，不印出來、也不看。
 *
 * 公司地位七階的名字寫字面值（作者定的字，F1 逐字比）；這一格其餘的字不寫在這裡，這一檔檢查形狀、讀法與「沒有佔位」。
 * 要收 checkStage 的畫面（F3），不能 enableAuto()：AUTO 下 out() 是空操作。
 */

fixTerm(100, 60);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, round1, seedRng, strip, syncW, unseedRng, wrap } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { STAGES, STAGE_NAMES, accordPhase, moodWord, stageName, stageOpened } = await import('../../src/core/tables.mjs');
const { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { ACTIONS, COMPUTE_BY_ORIGIN } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { STAGE_BODY, STAGE_EVENTS, checkStage, stageBody, stagePage } = await import('../../src/opinion.mjs');
const { OS_BARRED, OS_EXTRA, OS_GATED_OPEN, OS_PAGES, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { CHAINS, FLAVOR, MINOR, flavorText } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { ENDING_TIER, aftermathLines } = await import('../../src/aftermath.mjs');
const { aftermathProbe } = await import('../../src/audit.mjs');
const { ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS, accordStageBody, phaseLine } = await import('../../src/storylines/accord.mjs');
const { HISTORICS, checkHistorics } = await import('../../src/historics/historics-1.mjs');
const { bodyOf } = await import('../../src/screens.mjs');

T.setNoPause(true);

const HZ = 'hangzhou';
const KEYS = COMPANIES.map((co) => co.key);
const OTHERS = KEYS.filter((key) => key !== HZ);
const NAMES = ['沒人看好的團隊', '值得一試的選項', '開源社群的寵兒', '業界的預設選項', '家喻戶曉的名字', '世界各地的日常', '人類的公共財'];
/* 升階頁內文不准出現的詞：這一格沒有的東西 */
const NOT_HERE = ['園區', '出口管制', '參議員', '政府', '國家', '矽谷', '星際之門'];
/* 灰項理由整句的寬度上限：96 欄那一列「 ✗ 」之後看得到的欄數 */
const WHY_W = 61;
/* 行動說明的寬度上限，跟 content.test.mjs 同一個 */
const TAG_W = 66;
/* 等級邊界 L0~L9 */
const CAPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90];
/* 星際之門的四種旗標狀態 */
const FLAGS = [
  { stargate: false, stargate2: false, stargateDeclined: false },
  { stargate: true, stargate2: false, stargateDeclined: false },
  { stargate: true, stargate2: true, stargateDeclined: false },
  { stargate: false, stargate2: false, stargateDeclined: true },
];

const letters = (row) => (strip(row).match(/[\p{L}\p{N}]/gu) || []).length;
const ALNUM = /[A-Za-z0-9]/;

/* rows 是 wrap(text, …) 的結果；斷點兩邊都是英數，就是把一段英數切開了（寫法照 origin-hangzhou-text.test.mjs） */
function alnumSplits(text, rows) {
  const src = Array.from(strip(text));
  const hits = [];
  let p = 0;
  rows.forEach((row, idx) => {
    for (const ch of Array.from(strip(row))) {
      while (p < src.length && src[p] !== ch && src[p] === ' ') p++;
      if (src[p] === ch) p++;
    }
    if (idx + 1 < rows.length && p > 0 && p < src.length && ALNUM.test(src[p - 1]) && ALNUM.test(src[p])) {
      hits.push('「…' + strip(row).slice(-6) + '｜' + strip(rows[idx + 1]).slice(0, 6) + '…」');
    }
  });
  return hits;
}

/* 在 cols 欄的終端上跑 fn，跑完回到 100 欄 */
async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  syncW();
  try { return await fn(); } finally { process.env.COLS = '100'; syncW(); }
}

/* 收 fn 畫的每一行（去色碼） */
async function draw(fn) {
  const prev = T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(prev); }
  return lines.map(strip);
}

/* 那個開局、中局、錢付得起每一項的狀態 */
const mid = (origin, over = {}) => makeState({ origin, cap: 50, money: 5e9, turn: 20, ...over });
/* 那個開局的第一季，錢給足 */
function opening(key) {
  const state = newGame(COMPANY_BY_KEY[key], DIFFS.normal);
  state.money = 9e9;
  return state;
}
/* 標題列：畫面上帶公司名與「 · 」的那一行（去色碼） */
const titleOf = (lines, state) => strip(lines.find((line) => strip(line).includes(state.company + ' · ')) || '');
/* 行動選單地位那一行，照 loop.mjs 的 actionMenu（去色碼） */
const deskLine = (state) => '民意：' + moodWord(state.mood)[1] + '　　你的地位：' +
  stageName(state.origin, state.stage, stageOpened(state));

/* 走 choiceEvent 與 optionItems 的事件池 */
const EVENTS = [...MINOR, ...CHAINS, ...Object.values(CHAIN_FOLLOWUPS)].filter((e) => e && Array.isArray(e.opts));

describe('F1 公司地位七階在這一格讀這一格自己那一組名字', () => {
  test('開源開局的七個公司地位名字逐字照定稿，stageName 回的也是這七個名字', () => {
    assert.deepEqual(STAGE_NAMES[HZ], NAMES, 'STAGE_NAMES.hangzhou 不是定稿那七個名字');
    assert.equal(NAMES.length, STAGES.length, '名字的階數跟 STAGES 對不上');
    assert.deepEqual(NAMES.map((name, i) => stageName(HZ, i)), NAMES, 'stageName 對這一格回的不是這一組名字');
  });

  test('沒有自己那一組名字的開局，stageName 回 STAGES 的共用名字', () => {
    assert.ok(STAGE_NAMES && Object.getPrototypeOf(STAGE_NAMES) === null, 'STAGE_NAMES 不在或有原型');
    const shared = STAGES.map((stage) => stage.n);
    const misses = [...KEYS.filter((key) => !(key in STAGE_NAMES)), null, undefined, 'toString', 'constructor'];
    assert.ok(misses.length >= 6, '查不到的開局少了');
    for (const key of misses) {
      assert.deepEqual(shared.map((name, i) => stageName(key, i)), shared, String(key) + ' 沒有回共用那一組');
    }
  });
});

describe('F2 讀名字的地方', () => {
  test('src/ 除了 core/tables.mjs 沒有一處讀 STAGES 的 n', () => {
    const READ = /\bSTAGES\s*(?:\[[^\]]*\]|\.at\([^)]*\))\s*\.\s*n\b/g;
    const bad = [];
    for (const file of srcFiles()) {
      if (file === 'core/tables.mjs') continue;
      const { code } = classify(fs.readFileSync(path.join(SRC_DIR, file), 'utf8'));
      for (const hit of code.matchAll(READ)) bad.push(file + '：' + hit[0]);
    }
    assert.equal(bad.length, 0, report('這幾處讀的是共用那一組名字，不看開局', bad));
  });

  test('header 與 statusStrip 的標題列照開局印公司地位的名字：開源開局印自己那一組，車庫開局印共用那一組', async () => {
    for (let st = 0; st < STAGES.length; st++) {
      const hz = await mid(HZ, { stage: st, osPicks: ['full'] });
      const garage = { ...hz, origin: 'garage' };
      for (const [where, drawOf] of [['header', header], ['statusStrip', statusStrip]]) {
        const mine = titleOf(drawOf(hz), hz);
        const plain = titleOf(drawOf(garage), garage);
        assert.ok(mine.includes(' · ' + NAMES[st]), where + ' 第 ' + st + ' 階：' + mine);
        assert.ok(plain.includes(' · ' + STAGES[st].n), where + ' 車庫第 ' + st + ' 階：' + plain);
        assert.ok(!plain.includes(NAMES[st]), where + ' 車庫第 ' + st + ' 階讀到這一格的名字：' + plain);
      }
    }
  });
});

describe('F3 升階那一頁在這一格讀這一格的名字與內文', () => {
  test('stagePage：開源開局的大標題是那一階的名字，內文是 STAGE_BODY 那一段', async () => {
    assert.ok(STAGE_BODY && Object.getPrototypeOf(STAGE_BODY) === null, 'STAGE_BODY 不在或有原型');
    assert.equal(STAGE_BODY[HZ].length, STAGES.length, 'STAGE_BODY 這一格的段數跟 STAGES 的階數對不上');
    assert.equal(STAGE_BODY[HZ][0], null, '第 0 階沒有升階頁');
    const hz = await mid(HZ, { osPicks: ['full'] });
    for (let st = 1; st < STAGES.length; st++) {
      const page = stagePage(hz, st - 1, st);
      const where = '第 ' + st + ' 階';
      assert.equal(page.kicker, '公司地位 · ' + NAMES[st - 1] + ' → ' + NAMES[st], where + '的 kicker');
      assert.equal(page.title, NAMES[st], where + '的標題');
      assert.deepEqual(page.body, STAGE_BODY[HZ][st], where + '的內文不是 STAGE_BODY 那一段');
    }
  });

  test('stagePage：開源開局每一階的內文有字、沒有佔位、不提這個開局沒有的東西', async () => {
    const hz = await mid(HZ, { osPicks: ['full'] });
    for (let st = 1; st < STAGES.length; st++) {
      const page = stagePage(hz, st - 1, st);
      const where = '第 ' + st + ' 階';
      assert.ok(Array.isArray(page.body) && page.body.some((para) => para.trim()), where + '的內文是空的');
      const text = [page.title, ...page.body].join('\n');
      assert.ok(!text.includes('（佔位'), where + '還有佔位');
      for (const word of NOT_HERE) assert.ok(!text.includes(word), where + '寫到「' + word + '」');
    }
  });

  test('stagePage：沒有自己那一組名字的開局照 STAGE_EVENTS 印標題與內文', async () => {
    const hz = await mid(HZ, { osPicks: ['full'] });
    for (let st = 1; st < STAGES.length; st++) {
      const where = '第 ' + st + ' 階';
      for (const key of OTHERS.filter((key) => !(key in STAGE_NAMES))) {
        const other = stagePage({ ...hz, origin: key }, st - 1, st);
        assert.equal(other.title, STAGE_EVENTS[st].t, key + ' ' + where + '的標題');
        assert.deepEqual(other.body, STAGE_EVENTS[st].b, key + ' ' + where + '的內文');
        assert.equal(other.kicker, '公司地位 · ' + stageName(key, st - 1) + ' → ' + stageName(key, st), key + ' ' + where + '的 kicker');
      }
    }
  });

  test('stagePage：台北開局的大標題是那一階的名字，內文讀台北那一組、照季換字', async () => {
    const hz = await mid(HZ, { osPicks: ['full'] });
    for (let st = 1; st < STAGES.length; st++) {
      const where = '第 ' + st + ' 階';
      /* 台北有自己那一組名字與內文：大標題是名字，內文是 STAGE_BODY.taipei 那一段，讀季的那幾句照 state.q 換（stageBody） */
      const tp = { ...hz, origin: 'taipei' };
      const taipei = stagePage(tp, st - 1, st);
      assert.equal(taipei.title, STAGE_NAMES.taipei[st], 'taipei ' + where + '的標題');
      assert.deepEqual(taipei.body, stageBody(tp, st, STAGE_BODY.taipei[st]), 'taipei ' + where + '的內文');
      assert.equal(taipei.kicker, '公司地位 · ' + STAGE_NAMES.taipei[st - 1] + ' → ' + STAGE_NAMES.taipei[st],
        'taipei ' + where + '的 kicker');
    }
  });

  test('checkStage 升一階畫的那一頁印著開源開局前後兩階的名字、名字標題與這一階的內文', async () => {
    const squash = (text) => text.replace(/\s+/g, '');
    for (let st = 1; st < STAGES.length; st++) {
      /* 地位 = 能力 × 0.96 + 信任 × 0.24 + 人才 × 0.20 − 20；這樣造出來是門檻 + 1 */
      const over = { stage: st - 1, cap: (STAGES[st].at - 1) / 0.96, trust: 50, talent: 50, osPicks: ['full'] };
      const hz = await mid(HZ, over);
      const lines = await draw(() => checkStage(hz));
      const where = '第 ' + st + ' 階';
      assert.equal(hz.stage, st, where + '：探針沒有升上去');
      assert.ok(lines.some((line) => line.includes('公司地位 · ' + NAMES[st - 1] + ' → ' + NAMES[st])), where + '的 kicker');
      assert.ok(lines.some((line) => line.trim() === NAMES[st]), where + '沒有名字那一行標題');
      const shown = squash(lines.join(''));
      for (const para of STAGE_BODY[HZ][st]) assert.ok(shown.includes(squash(para)), where + '少了「' + para + '」');
    }
  });

  test('checkStage 升一階，時間線記的名字照開局：開源開局記自己的，車庫開局記共用的', async () => {
    for (let st = 1; st < STAGES.length; st++) {
      /* 地位 = 能力 × 0.96 + 信任 × 0.24 + 人才 × 0.20 − 20；這樣造出來是門檻 + 1 */
      const over = { stage: st - 1, cap: (STAGES[st].at - 1) / 0.96, trust: 50, talent: 50, osPicks: ['full'] };
      const hz = await mid(HZ, over);
      const garage = await mid('garage', over);
      hz.timeline = [];
      garage.timeline = [];
      await draw(() => checkStage(hz));
      await draw(() => checkStage(garage));
      const where = '第 ' + st + ' 階';
      assert.equal(hz.stage, st, where + '：探針沒有升上去');
      assert.equal(hz.timeline.at(-1).text, 'Prophecy 成為「' + NAMES[st] + '」', where + '的時間線');
      assert.equal(garage.timeline.at(-1).text, 'Prophecy 成為「' + STAGES[st].n + '」', where + '車庫的時間線');
    }
  });

  test('checkStage 升一階的數值變化，開源開局跟車庫開局逐欄相同', async () => {
    const numbers = (state) => JSON.stringify({ ...state, origin: '', timeline: state.timeline.length });
    for (let st = 1; st < STAGES.length; st++) {
      /* 地位 = 能力 × 0.96 + 信任 × 0.24 + 人才 × 0.20 − 20；這樣造出來是門檻 + 1 */
      const over = { stage: st - 1, cap: (STAGES[st].at - 1) / 0.96, trust: 50, talent: 50, osPicks: ['full'] };
      const hz = await mid(HZ, over);
      const garage = await mid('garage', over);
      hz.timeline = [];
      garage.timeline = [];
      assert.equal(numbers(hz), numbers(garage), '兩份探針一開始就不一樣');
      await draw(() => checkStage(hz));
      await draw(() => checkStage(garage));
      const where = '第 ' + st + ' 階';
      assert.equal(hz.stage, st, where + '：探針沒有升上去');
      assert.equal(numbers(hz), numbers(garage), where + '：這一格的數值變化跟車庫不一樣');
    }
  });
});

describe('F4 這一格的名字與新寫的段落放得下、折行不切開英數', () => {
  test('44 欄：開源開局每一階的名字在升階頁、標題列與行動選單地位那一行都放得下、不被截掉', async () => {
    const bad = [];
    await atCols(46, async () => {
      const hz = await mid(HZ);
      for (let prev = 0; prev < STAGES.length; prev++) {
        for (let st = prev + 1; st < STAGES.length; st++) {
          const row = '  ' + stagePage(hz, prev, st).kicker;
          if (displayWidth(row) > U.screenW) bad.push('kicker ' + prev + ' → ' + st + '：' + displayWidth(row) + ' 欄');
        }
      }
      for (let st = 0; st < STAGES.length; st++) {
        const state = await mid(HZ, { stage: st, osPicks: ['full'] });
        const rows = [['名字標題', '  ' + NAMES[st]], ['header 標題列', titleOf(header(state), state)],
          ['statusStrip 標題列', titleOf(statusStrip(state), state)], ['地位那一行', '  ' + deskLine(state)]];
        for (const [where, row] of rows) {
          if (displayWidth(row) > U.screenW) bad.push(where + ' 第 ' + st + ' 階：' + displayWidth(row) + ' 欄');
        }
        const title = titleOf(header(state), state);
        if (!title.includes(NAMES[st])) bad.push('header 標題列第 ' + st + ' 階：被截掉：' + title);
      }
    });
    assert.equal(bad.length, 0, report('44 欄放不下或被截掉的名字與標題列', bad));
  });

  test('開源開局的升階頁與開源提案頁，每一段 38 欄折完末行至少三個字', async () => {
    const state = await mid(HZ);
    const paras = new Map();
    for (let st = 1; st < STAGES.length; st++) {
      STAGE_BODY[HZ][st].forEach((para, k) => paras.set(strip(para), '升階頁第 ' + st + ' 階第 ' + (k + 1) + ' 段'));
    }
    const labels = openSourcePage(state, 1).items.map((it) => it.label);
    const leaders = [...state.rivals.map((rival) => rival.name), '任何對手'];
    const facts = [];
    for (const leader of leaders) for (const picked of labels) for (const lead of [0, 2, 4.1, 12, 88.8]) {
      /* 上一代的能力到不了 100（能力 100 遊戲就結束），最寬的數是 99.9 */
      for (const [lastGen, ordinal] of [[17, '最強'], [51.8, '第二強'], [99.9, '第六強'], [99.9, '第 7 強']]) {
        facts.push({ lastGen, ordinal, lead, dominant: lead > 4, narrow: lead > 0 && lead <= 4, leader, picked });
      }
    }
    OS_PAGES.forEach((page, idx) => {
      for (const fact of facts) {
        paras.set(strip(page.title(state, fact)), '開源提案第 ' + (idx + 1) + ' 次的標題');
        for (const para of page.body(state, fact)) paras.set(strip(para), '開源提案第 ' + (idx + 1) + ' 次');
      }
    });
    const bad = [];
    for (const [para, where] of paras) {
      if (!para.trim()) continue;
      const rows = wrap(para, 38);
      if (rows.length > 1 && letters(rows.at(-1)) < 3) bad.push(where + '：38 欄末行只剩「' + rows.at(-1) + '」：' + para);
    }
    assert.ok(paras.size >= 30, '只收到 ' + paras.size + ' 段');
    assert.equal(bad.length, 0, report('38 欄折完末行太短或切開英數的段落', bad));
  });

  test('開源開局的升階頁與開源提案頁，每一段在畫面 44～96 欄寬都不切開英數', async () => {
    const state = await mid(HZ);
    const paras = new Map();
    for (let st = 1; st < STAGES.length; st++) {
      STAGE_BODY[HZ][st].forEach((para, k) => paras.set(strip(para), '升階頁第 ' + st + ' 階第 ' + (k + 1) + ' 段'));
    }
    const labels = openSourcePage(state, 1).items.map((it) => it.label);
    const leaders = [...state.rivals.map((rival) => rival.name), '任何對手'];
    const facts = [];
    for (const leader of leaders) for (const picked of labels) for (const lead of [0, 2, 4.1, 12, 88.8]) {
      /* 上一代的能力到不了 100（能力 100 遊戲就結束），最寬的數是 99.9 */
      for (const [lastGen, ordinal] of [[17, '最強'], [51.8, '第二強'], [99.9, '第六強'], [99.9, '第 7 強']]) {
        facts.push({ lastGen, ordinal, lead, dominant: lead > 4, narrow: lead > 0 && lead <= 4, leader, picked });
      }
    }
    OS_PAGES.forEach((page, idx) => {
      for (const fact of facts) {
        paras.set(strip(page.title(state, fact)), '開源提案第 ' + (idx + 1) + ' 次的標題');
        for (const para of page.body(state, fact)) paras.set(strip(para), '開源提案第 ' + (idx + 1) + ' 次');
      }
    });
    const bad = [];
    for (const [para, where] of paras) {
      if (!para.trim()) continue;
      for (let sw = 44; sw <= 96; sw++) {
        const hits = alnumSplits(para, wrap(para, sw - 6));
        if (hits.length) bad.push(where + '：screenW ' + sw + ' 切開英數：' + hits.join('') + ' ' + para);
      }
    }
    assert.ok(paras.size >= 30, '只收到 ' + paras.size + ' 段');
    assert.equal(bad.length, 0, report('38 欄折完末行太短或切開英數的段落', bad));
  });
});

describe('F5 開源提案頁的通用字', () => {
  /* story 裡考據那一行的前一行（內文之後的空行）是第幾行 */
  const cutOf = (story) => story.findIndex((line) => strip(line).trim().startsWith('考據')) - 1;

  test('開源提案三頁在每一個開局都沒有佔位', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      for (const key of KEYS) {
        const page = pages[key];
        assert.ok(!page.title.includes('（佔位') && !page.story.map(strip).join('\n').includes('（佔位'), key + ' ' + where + '還有佔位');
      }
    }
  });

  test('開源提案三頁通用的標題與內文，四個開局逐字相同', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      for (const key of KEYS) {
        const page = pages[key];
        const extra = OS_EXTRA[key]
          ? OS_EXTRA[key](states[key], page.fact, n).flatMap((para) => wrap(para, U.screenW - 6)).map((row) => '   ' + row) : [];
        const cut = cutOf(page.story);
        assert.equal(page.title, plain.title, key + ' ' + where + '的標題');
        assert.deepEqual([...page.story.slice(0, cut - extra.length), ...page.story.slice(cut)], plain.story,
          key + ' ' + where + '：通用的那一部分跟車庫不一樣');
      }
    }
  });

  test('開源提案三頁畫出來的內文就是 OS_PAGES 那一份', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      const paras = OS_PAGES[n - 1].body(states.garage, plain.fact);
      const rendered = paras.flatMap((para) => wrap(para, U.screenW - 6)).map((row) => '   ' + row);
      assert.deepEqual(plain.story.slice(5, 5 + rendered.length), rendered, where + '：畫出來的不是 OS_PAGES 那一份');
    }
  });

  test('開源提案的事實行寫著上一代能力與世界排名', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      const paras = OS_PAGES[n - 1].body(states.garage, plain.fact);
      const [fact] = paras.slice(1, 3);
      assert.ok(fact.includes(String(round1(plain.fact.lastGen))) && fact.includes(plain.fact.ordinal), where + '的事實行：' + fact);
    }
  });

  test('領先很大時，開源提案事實行的下一句是黃字，寫著最強那一家與領先幾點', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      const paras = OS_PAGES[n - 1].body(states.garage, plain.fact);
      const [, branch] = paras.slice(1, 3);
      if (plain.dominant) {
        assert.ok(branch.startsWith(C.Yel), where + '領先那一支不是黃字');
        assert.ok(branch.includes(plain.fact.leader) && branch.includes(String(round1(plain.fact.lead))), where + '：領先那一支沒有帶最強那一家或領先幾點：' + branch);
      }
    }
  });

  test('第 2、3 次開源提案多一行回聲，寫著上一次選的那一項', async () => {
    const base = await mid('garage');
    const lead = { ...base, dawn: { ...base.dawn, cap: 10 },
      rivals: base.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? 30 : 20 })) };
    const trail = { ...base, rivals: base.rivals.map((rival) => ({ ...rival, cap: 60 })) };
    assert.ok(openSourcePage(lead, 1).dominant && !openSourcePage(trail, 1).dominant, '探針沒有造出領先與不領先兩支');
    const values = openSourcePage(base, 1).items.map((it) => it.value);
    for (const probe of [lead, trail]) for (const value of values) for (let n = 1; n <= 3; n++) {
      const states = Object.fromEntries(KEYS.map((key) => [key, { ...probe, origin: key, osPicks: [value] }]));
      const pages = Object.fromEntries(KEYS.map((key) => [key, openSourcePage(states[key], n)]));
      const plain = pages.garage;
      const where = '第 ' + n + ' 次（' + (plain.dominant ? '領先' : '不領先') + '，上一次 ' + value + '）';
      const paras = OS_PAGES[n - 1].body(states.garage, plain.fact);
      if (n > 1) assert.ok(paras.some((para) => para.includes(plain.fact.picked)), where + '沒有回聲行');
    }
  });
});

describe('F6 這一格每一個灰項印自己的一句行內理由', () => {
  /* 查不到理由的開局印的那一句：國防部開局世界 L2 的公開呼籲那一項 */
  const fallback = () => {
    const defense = opening('defense');
    defense.worldLevel = 2;
    return actionItems(defense).find((it) => it.value === 'appeal').reason;
  };

  /* 一個灰項的理由對它的說明（每一層、每一行）：[哪裡, 理由, 說明的每一行] */
  function checkWhy(bad, where, reason, lines) {
    if (typeof reason !== 'string' || !reason.trim()) { bad.push(where + '：沒有理由'); return; }
    if (reason === fallback() || reason.includes('（佔位')) bad.push(where + '：還是預設句：' + reason);
    if (reason.includes('\n')) bad.push(where + '：不是一行：' + reason);
    if (displayWidth(reason) > WHY_W) bad.push(where + '：' + displayWidth(reason) + ' 欄，上限 ' + WHY_W + '：' + reason);
    for (const line of lines) {
      if (reason === line || reason.includes(line)) bad.push(where + '：重複了說明的一行：' + line);
    }
  }

  test('這一格每一個灰項都有自己的理由：不是預設句、一行、61 欄以內、不等於也不包含那一項說明的任何一行；同一頁各不相同', async () => {
    const hz = await mid(HZ);
    hz.dawn.revealed = true;
    const bad = [];
    let seen = 0;
    for (const action of ACTIONS.filter((one) => one.barred && one.barred[HZ])) {
      const reasons = new Set();
      const lines = [];
      for (let stage = 0; stage < STAGES.length; stage++) {
        const probe = { ...hz, stage };
        const it = actionItems(probe).find((item) => item.value === action.id);
        assert.ok(it && it.disabled, action.id + ' 在地位 ' + stage + ' 不是灰項');
        reasons.add(it.reason);
        lines.push(...action.barred[HZ](probe));
      }
      assert.equal(reasons.size, 1, action.id + ' 的理由隨地位換了');
      checkWhy(bad, '行動 ' + action.id, [...reasons][0], lines);
      seen++;
    }
    for (const e of EVENTS.filter((one) => one.opts.some((o) => o.barred && o.barred[HZ]))) {
      const grey = e.opts.map((o, i) => (o.barred && o.barred[HZ] ? i : -1)).filter((i) => i >= 0);
      const reasons = grey.map((i) => optionItems(hz, e)[i].reason);
      for (const [k, i] of grey.entries()) {
        const lines = [];
        for (let stage = 0; stage < STAGES.length; stage++) lines.push(e.opts[i].barred[HZ]({ ...hz, stage }));
        for (let stage = 0; stage < STAGES.length; stage++) {
          assert.equal(optionItems({ ...hz, stage }, e)[i].reason, reasons[k], e.id + ' 第 ' + (i + 1) + ' 項的理由隨地位換了');
        }
        checkWhy(bad, e.id + ' 第 ' + (i + 1) + ' 項', reasons[k], lines);
        seen++;
      }
      if (new Set(reasons).size !== reasons.length) bad.push(e.id + '：同一頁的理由有重複：' + reasons.join(' / '));
    }
    /* 開源提案那一頁：四家對手停在上一代減門檻，領先正好等於學術機構那一項的門檻，三項灰 */
    const os = { ...hz, rivals: hz.rivals.map((rival) => ({ ...rival, cap: hz.cap - 11 - OS_GATED_OPEN[HZ] })) };
    for (let n = 1; n <= 3; n++) {
      const page = openSourcePage(os, n);
      const grey = page.items.filter((it) => it.disabled);
      assert.deepEqual(grey.map((it) => it.value), ['gated', 'paper', 'refuse'], '第 ' + n + ' 次的灰項');
      for (const it of grey) {
        const lines = [1, 2, 3].map((nth) => OS_BARRED[HZ](os, nth, it));
        checkWhy(bad, '開源提案第 ' + n + ' 次 ' + it.value, it.reason, lines);
        seen++;
      }
      const reasons = grey.map((it) => it.reason);
      if (new Set(reasons).size !== reasons.length) bad.push('開源提案第 ' + n + ' 次：同一頁的理由有重複：' + reasons.join(' / '));
    }
    assert.ok(seen >= 14, '只掃到 ' + seen + ' 個灰項');
    assert.equal(bad.length, 0, report('這一格灰項的行內理由不對', bad));
  });

  test('查不到理由的開局：國防部的公開呼籲與軍事合約第 2、3 項印同一個預設句；台北的偷情報印自己那一句', () => {
    const reason = fallback();
    assert.ok(typeof reason === 'string' && reason.trim(), '國防部的公開呼籲沒有理由');
    const defense = opening('defense');
    const order = MINOR.find((e) => e.id === 'defense_order');
    for (const i of [1, 2]) assert.equal(optionItems(defense, order)[i].reason, reason, '軍事合約第 ' + (i + 1) + ' 項');
    const own = actionItems(opening('taipei')).find((it) => it.value === 'espionage').reason;
    assert.ok(typeof own === 'string' && own.trim() && own !== reason, '台北的偷情報印的是預設句：' + own);
    assert.ok(!own.includes('\n') && displayWidth(own) <= WHY_W, '台北的偷情報那一句 ' + displayWidth(own) + ' 欄：' + own);
  });
});

describe('F7 擴建算力叢集的說明在這一格讀這一格自己那一條', () => {
  const compute = ACTIONS.find((a) => a.id === 'compute');

  test('開源開局的算力說明是一級一層的十層，每層兩行、放得下、沒有佔位、各不相同', () => {
    const ladder = COMPUTE_BY_ORIGIN && COMPUTE_BY_ORIGIN[HZ];
    assert.equal(typeof ladder, 'function', 'COMPUTE_BY_ORIGIN 沒有這一格');
    assert.deepEqual(ladder.tiers, CAPS, '不是一級一層的十層');
    const layers = CAPS.map((cap) => ladder({ cap, marks: {} }));
    for (const [k, lines] of layers.entries()) {
      assert.equal(lines.length, 2, 'L' + k + ' 不是兩行');
      for (const line of lines) {
        assert.ok(line.trim() && !line.includes('（佔位'), 'L' + k + '：空的或還是佔位：' + line);
        assert.ok(displayWidth(line) <= TAG_W, 'L' + k + ' ' + displayWidth(line) + ' 欄：' + line);
      }
    }
    assert.equal(new Set(layers.map((lines) => lines.join('|'))).size, CAPS.length, '有兩層是同一組字');
  });

  test('行動選單的算力說明照能力讀開源開局自己那一條，星際之門的旗標不影響', async () => {
    const ladder = COMPUTE_BY_ORIGIN && COMPUTE_BY_ORIGIN[HZ];
    assert.equal(typeof ladder, 'function', 'COMPUTE_BY_ORIGIN 沒有這一格');
    assert.ok(Object.getPrototypeOf(COMPUTE_BY_ORIGIN) === null, 'COMPUTE_BY_ORIGIN 有原型');
    assert.equal(compute.tag.ladders[HZ], ladder, 'tag.ladders 沒有掛這一條');
    const layers = CAPS.map((cap) => ladder({ cap, marks: {} }));
    for (const [k, cap] of CAPS.entries()) for (const flags of FLAGS) {
      const state = await mid(HZ, { cap, ...flags });
      assert.deepEqual(actionItems(state).find((it) => it.value === 'compute').tag, layers[k],
        '能力 ' + cap + ' ' + JSON.stringify(flags) + '：選單上不是 L' + k + ' 那一層');
    }
  });

  test('車庫那一格四種旗標：每一級讀到的跟旗標分派的那一條子梯子相同', async () => {
    const ladderOf = (flags) => (flags.stargateDeclined ? 'declined' : flags.stargate2 ? 'p2' : flags.stargate ? 'p1' : 'solo');
    for (const cap of CAPS) for (const flags of FLAGS) {
      const state = await mid('garage', { cap, ...flags });
      assert.deepEqual(compute.tag(state), compute.tag.ladders[ladderOf(flags)](state),
        '車庫能力 ' + cap + ' ' + JSON.stringify(flags));
    }
  });
});

describe('F8 結算頁的頁首四個開局同一句', () => {
  test('四個開局 aftermathLines 的第一行是同一句、沒有佔位；44 欄放得下', async () => {
    const key = Object.keys(ENDING_TIER).find((one) => ENDING_TIER[one] !== 'none');
    await atCols(46, () => {
      const heads = KEYS.map((origin) => {
        const probe = aftermathProbe('helion', true);
        probe.origin = origin;
        return aftermathLines(probe, key)[0];
      });
      assert.ok(heads.every((line) => typeof line === 'string' && strip(line).trim()), '有開局沒有頁首');
      assert.equal(new Set(heads).size, 1, '四個開局的頁首不一樣：' + heads.map(strip).join(' / '));
      assert.ok(!strip(heads[0]).includes('（佔位'), '頁首還是佔位：' + strip(heads[0]));
      assert.ok(displayWidth(strip(heads[0])) <= U.screenW, '頁首 ' + displayWidth(strip(heads[0])) + ' 欄');
    });
  });
});

/* ── F9、F10 共用的 ───────────────────────────────────────────────── */

/* 池子裡 id 那一則；找不到就紅 */
const find = (pool, id) => {
  const e = pool.find((one) => one.id === id);
  assert.ok(e, '找不到 ' + id);
  return e;
};
const onlyText = (list) => list.filter((one) => typeof one === 'string');
/* 一則事件畫出來的字：kicker、標題、內文每一個元素、每一項的名字、hint 與說明（optionItems，跟 choiceEvent 同一份） */
const eventPage = (e, st) => onlyText([e.kicker, typeof e.t === 'function' ? e.t(st, {}) : e.t, ...bodyOf(e.b, st, {}),
  ...(e.opts ? optionItems(st, e).flatMap((it) => [it.label, strip(String(it.hint || '')), it.tag]) : [])]);

describe('F9 共管那一條線在這一格照這一格自己的程序寫', () => {
  /* 別處的程序：聽證會與議員個別投票 */
  const ELSEWHERE = ['聽證', '要求舉行', '我不投票'];

  test('五頁一池畫出來的字不寫聽證與個別投票，出席那一項的名字是這一格自己那一版', async () => {
    const bad = [];
    const hz = await mid(HZ);
    const ph = accordPhase(75);
    const stage = ACCORD_STAGES.find((one) => one.at === 75);
    const domestic = find(PACT_EVENTS, 'pactDomestic');
    const pages = [
      ['talkDefense', eventPage(find(TALK_EVENTS, 'talkDefense'), hz)],
      ['批准程序那一場', onlyText([stage.kicker, stage.title, ...accordStageBody(hz, stage)])],
      ['talkLeak', eventPage(find(TALK_EVENTS, 'talkLeak'), hz)],
      ['pactDomestic', eventPage(domestic, hz)],
      ['批准程序停滯那一池', ph.fail.map((line) => phaseLine(hz, ph, line))],
    ];
    for (const [where, lines] of pages) {
      assert.ok(lines.length >= 4, where + ' 只畫出 ' + lines.length + ' 個元素');
      for (const text of lines) {
        const hits = ELSEWHERE.filter((word) => text.includes(word));
        if (hits.length) bad.push(where + '：寫了「' + hits.join('、') + '」：' + text);
      }
    }
    assert.equal(pages[4][1].length, 4, '批准程序停滯那一池不是四句');

    const label = optionItems(hz, domestic)[0].label;
    if (label === domestic.opts[0].label) bad.push('pactDomestic 第一項的名字：還是通用那一版：' + label);
    if (label.includes('作證')) bad.push('pactDomestic 第一項的名字：寫了「作證」：' + label);
    assert.equal(bad.length, 0, report('這一格的共管那一條線讀到別處的程序', bad));
  });
});

describe('F10 這一格沒有園區，補上的那四格也不提園區', () => {
  /* 融合併網那一則（ignition）在 origin 那一格演一次：時間線最後一筆的 note */
  const IGNITION = find(HISTORICS, 'ignition');
  async function ignitionNote(origin) {
    const st = await makeState({ origin, cap: 95, compute: 200, align: 90, money: 1e6, trust: 70, mood: 50, board: 50, reg: 50,
      accord: 50, stage: 4, turn: 30, incidents: 0 });
    st.seen.histRoster = '|ignition|';
    const at = HISTORICS.indexOf(IGNITION);
    HISTORICS[at] = { ...IGNITION, cond: () => true, p: 1 };
    seedRng(7);
    try { await draw(() => checkHistorics(st)); } finally { unseedRng(); HISTORICS[at] = IGNITION; }
    return st.timeline.at(-1).note;
  }

  test('業界動態房租那一則、冷卻水第一項的名字、融合併網那一頁與它的時間線，這一格都讀不到園區', async () => {
    const bad = [];
    const hz = await mid(HZ);
    const rent = FLAVOR.find((one) => one.word === 'rentNews');
    assert.ok(rent, '找不到房租那一則業界動態');
    const coolant = find(MINOR, 'coolant_leak');
    const site = [
      ['業界動態房租那一則', [flavorText(hz, rent)]],
      ['冷卻水第一項的名字', [optionItems(hz, coolant)[0].label]],
      ['融合併網那一頁', onlyText([IGNITION.kicker, IGNITION.title, ...bodyOf(IGNITION.body, hz, {})])],
      ['融合併網的時間線', [await ignitionNote(HZ)]],
    ];
    for (const [where, lines] of site) {
      for (const text of lines) if (String(text).includes('園區')) bad.push(where + '：寫了「園區」：' + text);
    }
    assert.equal(bad.length, 0, report('這一格沒有園區，補上的那幾格卻提了', bad));
  });
});
