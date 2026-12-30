import { ACT_TAG_ROWS, ACTIONS, appealPage, paperLine, testifyLine, TREATY_BREAKS } from './actions.mjs';
import { aftermathLines, ENDING_TIER } from './aftermath.mjs';
import { accordPhase, moodWord, stageName, stageOpened, STAGES, TL_STYLE } from './core/tables.mjs';
import { capBegin, capEnd, goldBox, link, menuBodyH, menuBudget, menuLines, NOPAUSE, setNoPause } from './core/term.mjs';
import { ARGV, C, displayWidth, fit, pad, screenW, seedRng, strip, unseedRng, wrap } from './core/util.mjs';
import { syncW, termRows } from './core/util.mjs';
import { header, statusStrip } from './dashboard.mjs';
import { dateStr, DEAN_QUOTES, debtDropText, recomputeRisk } from './derive.mjs';
import { BUILD_NEWS, GONE_NEWS, rivalEcho, TAIPEI_BROKE_WARN, tickEconomy, tickRivals } from './economy.mjs';
import { ENDINGS, showEnding } from './endings.mjs';
import { autoColor, EC, optionItems, refOf } from './events.mjs';
import { decideApply, decideItems, decideStory, frameTl } from './events.mjs';
import { CHAINS, FLAVOR, flavorText, MINOR } from './events/event-pack-1.mjs';
import { CHAIN_FOLLOWUPS, followupKicker } from './events/followups.mjs';
import { RIVAL_AFTERMATH, RIVAL_EVENTS, RIVAL_VISITS } from './events/rival-events.mjs';
import { RIVAL_GONE3, RIVAL_NEWS, RIVAL_OS_REPLY } from './events/rival-events.mjs';
import { GRACE_CHAIN } from './grace.mjs';
import { genevaRt, HISTORICS } from './historics/historics-1.mjs';
import { INCIDENTS, leakPage } from './incidents.mjs';
import { originItems } from './intro.mjs';
import { LEGENDS, passPage, personItems, swapPage } from './legends/legends.mjs';
import { DEAN_FOLLOWUPS, REAL_LEGENDS } from './legends/real-people.mjs';
import { actionItems, unlockTick } from './loop.mjs';
import { milestonePage, MILESTONES } from './milestones.mjs';
import { missedLines, nameplateLines } from './missed.mjs';
import { PUBLIC_EVENTS, publicEvent, publicTick, stagePage } from './opinion.mjs';
import { LEVEL_REACTIONS, levelBody, publicTitle } from './opinion.mjs';
import { REFS } from './refs.mjs';
import { rivalPages, rivalScreen } from './rivals.mjs';
import { checkDefection, hirePage, recruitPage, ROSTER, rosterScreen, TAIPEI_ROSTER } from './roster.mjs';
import { rulesScreen } from './rules.mjs';
import { alignUnlockPage, redteamUnlockPage, riskRevealPage } from './safety.mjs';
import { askItems, bodyOf, eventLines, logRows, newsRows, reportScreen } from './screens.mjs';
import { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame, openingLine } from './state.mjs';
import { ACCORD_STAGES, accordTick, PACT_EVENTS, pactTick, phaseLine, TALK_EVENTS } from './storylines/accord.mjs';
import { ACCORD_SETBACK, setbackLine } from './storylines/accord.mjs';
import { accordAskPage, accordRefusePage } from './storylines/accord.mjs';
import { HALT_AUTO_NEWS, haltAskPage, haltHoldPage, haltPressPage } from './storylines/accord.mjs';
import { PUSH_NEWS, selfAskPage, selfResultPage } from './storylines/accord.mjs';
import { credDoorsPage, dawnReportPage, tickDawn } from './storylines/dawn.mjs';
import { DAWN_NEWS } from './storylines/dawn.mjs';
import { COMMUNITY, communityPage, fullDeed, openSourcePage, OS_BEATS, osBeatPage } from './storylines/opensource.mjs';
import { heldLine, ORACLE, ORACLE_ORIGIN_PARA } from './storylines/oracle.mjs';
import { patronStory } from './storylines/patron.mjs';
import { REID } from './storylines/reid.mjs';
import { SECRETS } from './storylines/secret.mjs';
import { taipeiAskPage, taipeiDeclinePage, taipeiGoldPage } from './storylines/taipei.mjs';
import { ACTION_EXPORT, takeoffTick } from './storylines/takeoff.mjs';
import { tl, tlBudget, tlEntryLines, tlPageLines, tlPaginate, tlRowH } from './timeline.mjs';

/*
 * ── 業界動態（state.news）的取樣 ─────────────────────────────────
 *
 * 其他內容都是靜態的池子，走一遍陣列就掃完了。業界動態不是：每一則都是季度
 * 結算的 tick 函式當場組出來的字串（而且自己帶色碼），所以掃法只能是把那幾支
 * tick 跑在一整排不同的狀態上，把吐出來的每一則收起來。
 *
 * 亂數先上種子、跑完還原，這樣每次跑出來的是同一批 ——
 * 否則「超寬的行：0」會變成運氣。
 */
/** @type {[string, (state: any) => void][]} */
const NEWS_TICKS = [
  ['economy.mjs', tickEconomy], ['economy.mjs', tickRivals], ['economy.mjs', rivalEcho],
  ['storylines/accord.mjs', accordTick], ['storylines/accord.mjs', pactTick],
  ['opinion.mjs', publicTick], ['storylines/takeoff.mjs', takeoffTick],
  ['storylines/dawn.mjs', tickDawn],
  ['loop.mjs', unlockTick],
];

function newsProbe(i) {
  const state = newGame(COMPANIES[i % COMPANIES.length], DIFFS.normal);
  const cap = 6 + (i * 7) % 92;
  Object.assign(state, {
    cap, align: cap * (0.45 + (i % 6) * 0.11), compute: 20 + (i % 9) * 40,
    talent: 30 + (i % 7) * 10, money: [-9e3, 90, 900, 4e4, 2e6][i % 5],
    trust: (i * 13) % 100, mood: (i * 29) % 100, reg: (i * 17) % 100,
    board: (i * 23) % 100, debt: (i * 11) % 80, stage: i % 6,
    turn: 4 + (i % 44), worldLevel: i % 11, coverups: i % 5, incidents: i % 7,
    accord: [0, 12, 40, 70, 96][i % 5], pact: [100, 62, 47, 24, 7][i % 5],
    united: i % 3 === 0, takeoff: cap >= 60, takeoffQ: i % 9, takeoffHeat: (i % 9) * 0.4,
    stargate: i % 2 === 0, buildQ: i % 4, buildPer: 1 + (i % 5) * 0.7,
    patron: i % 3 === 1, deanSiphon: i % 2 === 1, autoResearch: i % 2 === 0,
    revQ: 40 * (1 + i % 60), lastRevenue: 40 * (1 + i % 60), lastWorldCap: cap - (i % 7),
    marks: { open: (i % 4) * 5, cover: (i % 3) * 5 },
  });
  state.dawn.revealed = i % 2 === 0;
  /* 揭露了的那一半當第一份簡報演過：曙光帶名字的那一則等那一頁演過才推（storylines/dawn.mjs 的 tickDawn） */
  state.dawn.reportLevel = state.dawn.revealed ? 1 : 0;
  state.dawn.cap = cap * 0.9;
  state.staff = [ROSTER[3], ROSTER[6], ROSTER[8]].map((x) => ({ ...x }));
  return state;
}

/** 稽核與測試共用的取樣。回傳 { from, text }，from 是推出這一則的模組。 */
export function collectNews(n = 400) {
  const rows = [], seen = new Set();
  seedRng(20260919);
  for (let i = 0; i < n; i++) {
    for (const [from, tick] of NEWS_TICKS) {
      const state = newsProbe(i);
      tick(state);
      /* 寫到真實人物的那幾則是帶 real 的 String 物件（economy.mjs 的 realNews）：取樣收的是它的字 */
      for (const text of state.news.map(String)) {
        if (seen.has(text)) continue;
        seen.add(text); rows.push({ from, text });
      }
    }
  }
  unseedRng();
  return rows;
}

/*
 * ── 結局頁的取樣 ─────────────────────────────────────────────
 *
 * 整頁要掃的是敘事，加上評級、十一項統計、難度、評語、「他們會記得的你」
 * 與「你沒有走到的那些」這六塊 —— 少掃一塊，那一塊超寬就不會變紅字。
 * 那是玩家整局的最後一頁，也是唯一一頁不會再有下一頁去補救的。
 *
 * 掃法跟業界動態同一個形狀：不能走一遍陣列（整頁是當場組出來的），
 * 所以把 showEnding() 整支跑起來，把它印出來的每一行收回來。
 * 亂數先上種子再還原 —— missed.mjs 會抽人，不定住的話「超寬的行：0」是運氣。
 *
 * 同一份探針也是結算頁的底：Heliacal 走到第三級、共同緊急暫停按的就是它，其餘三家停在第二級；
 * Heliacal 的帳兩邊各三項（含錢）、交換到上限。別家也有帳與交換次數 —— 結算頁不該印它們。
 * showEnding 不讀這幾個欄位。
 */
function endingProbe() {
  const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  Object.assign(state, {
    cap: 96.4, align: 88.2, compute: 412, talent: 93, money: 8.4e5,
    revQ: 3.1e4, lastRevenue: 3.1e4, trust: 71, mood: 58, reg: 63, board: 52,
    debt: 18, stage: 5, turn: 47, year: 2037, q: 4, worldLevel: 9,
    incidents: 7, coverups: 2, appeals: 3, openReports: 2, diff: 'brutal',
    marks: { open: 9, cover: 4, mend: 7, pay: 12, defer: 3, people: 6, spend: 8, invite: 2, quiet: 5 },
    acts: { train: 14, deploy: 9, align: 11 },
    rel: { helion: 3, changming: 2, aurelian: 2, covenant: 2 },
    relAt: {
      helion: { 1: { turn: 9, y: 2028, q: 2 }, 2: { turn: 21, y: 2031, q: 2 }, 3: { turn: 44, y: 2037, q: 1 } },
      changming: { 1: { turn: 14, y: 2029, q: 3 }, 2: { turn: 26, y: 2032, q: 3 } },
      aurelian: { 1: { turn: 11, y: 2028, q: 4 }, 2: { turn: 33, y: 2034, q: 2 } },
      covenant: { 1: { turn: 17, y: 2030, q: 2 }, 2: { turn: 38, y: 2035, q: 3 } },
    },
    relTrades: { helion: 2, changming: 1, aurelian: 2, covenant: 0 },
    relPlays: { helion: 5, changming: 3, aurelian: 4, covenant: 2 },
    relGave: { helion: { money: -18400, trust: -6, board: -4 }, changming: { money: -300 }, aurelian: {},
               covenant: { talent: -2 } },
    relGot: { helion: { money: 26400, compute: 12, debt: -5.5 }, changming: {}, aurelian: { align: 1.5 },
              covenant: {} },
    haltWho: ['helion'],
  });
  state.dawn.revealed = true; state.dawn.cap = 88.1;
  state.ledger = [0, 1, 2, 3, 4, 5].map((i) => ({
    y: 2029 + i * 2, q: (i % 4) + 1, kind: 'minor', id: 'probe' + i,
    t: '一段長度接近上限的事件標題，用來把那一欄撐到最寬',
    l: '一個也不短的選項標籤', m: ['pay', 'open'],
  }));
  return state;
}

/** 一個結局的整頁渲染。--audit 與合約測試共用這一支。 */
/* key 那一個結局頁整頁抓下來；tweak 改 endingProbe() 那一局（量讀 state 的評語變體用） */
export async function collectEnding(key, tweak = (probe) => probe) {
  const wasNoPause = NOPAUSE;
  setNoPause(true);
  seedRng(20260919);
  const prev = capBegin();
  let lines;
  try {
    await showEnding(tweak(endingProbe()), key, { rival: 'Helios Dynamics' });
  } finally {
    lines = capEnd(prev);
    unseedRng();
    setNoPause(wasNoPause);
  }
  return lines;
}

/*
 * 四家結算段落裡讀 did() 的那幾件（memory.mjs 的 DID），一局裡都做過：借名給 Heliacal（hel_l1 第一項）、
 * 第三級派十個人去 Signatory（cov_l3 第一項）、派人去修長明（cm_l3 第一項的一般版：長明付了那一筆錢）、
 * 按過第 41 條（haltCount）。aftermathProbe 的 done 為真時套上；只改探針。
 */
function didProbe(probe) {
  probe.chose = { ...probe.chose, hel_l1: 0, cov_l3: 0, cm_l3: 0 };
  probe.relGot.changming = { ...probe.relGot.changming, money: Math.max(260, probe.relGot.changming.money || 0) };
  probe.haltCount = Math.max(1, probe.haltCount || 0);
}

/*
 * 結算頁的一局，以 endingProbe() 為底：holder 那一家走到第三級、帶著 Heliacal 的那一份帳與日期，
 * Heliacal 換成 holder 原本那一份；halted 決定 haltWho 裡有沒有 holder。shape 另外四種局面：
 *   'l2'    沒有任何一家走到第三級，四家都停在第二級
 *   'gone'  holder 與 state.rivals 裡第一家不是它的那一家（停在第二級）都解散了
 *   'two'   holder 之外 state.rivals 裡排最前面的那一家也走到第三級（晚一季）
 *   'all'   四家都走到第三級，其餘三家照 state.rivals 的順序一季晚一季
 * done 為真的局，四家段落裡讀 did() 的那幾件都做過（didProbe），函式格印成立那一支；預設都沒做過。
 */
export function aftermathProbe(holder, halted, shape = '', done = false) {
  const probe = endingProbe();
  for (const field of ['rel', 'relAt', 'relTrades', 'relPlays', 'relGave', 'relGot']) {
    const table = probe[field];
    [table.helion, table[holder]] = [table[holder], table.helion];
  }
  probe.haltWho = halted ? [holder] : [];
  if (shape === 'l2') probe.rel[holder] = 2;
  if (shape === 'gone') {
    const gone = [holder, probe.rivals.find((rival) => rival.key !== holder).key];
    for (const rival of probe.rivals) if (gone.includes(rival.key)) rival.alive = false;
  }
  if (shape === 'two' || shape === 'all') {
    const others = probe.rivals.filter((rival) => rival.key !== holder).slice(0, shape === 'two' ? 1 : 3);
    others.forEach((rival, order) => {
      probe.rel[rival.key] = 3;
      probe.relAt[rival.key][3] = { turn: 45 + order, y: 2037, q: 2 + order };
    });
  }
  if (done) didProbe(probe);
  return probe;
}

/* 結算頁的一份渲染：aftermathProbe 那一局照 key 那個結局畫出來的每一行。--audit 與合約測試共用這一支。 */
export const collectAftermath = (key, holder, halted, shape, done) =>
  aftermathLines(aftermathProbe(holder, halted, shape, done), key);

/* 一份渲染去色碼、去掉所有空白之後接成一串：段落折行時斷點上的半形空白會被丟掉，比對段落要兩邊都去掉。 */
const squash = (lines) => lines.map((line) => strip(line)).join('').replace(/\s+/g, '');

/*
 * 結算頁的掃描：44 與 96 欄 × 每一個結局 × 四家輪流當第三級那一家 × 按與沒按 × 五種局面 × 做過與沒做過
 * （didProbe），每一份交給 check(行, 哪一份)。回傳 RIVAL_AFTERMATH 的段落格數（total）、沒有在任何一頁上出現的格
 * （missing）與給 --audit 印的一句（note）—— 沒掃到的段落，「超寬的行：0」證明不了它。
 * 段落裡的函式格算一格，照掃過的每一局各解一次：解出來的每一版都要在某一頁上，兩支少一支就算沒印出來。
 */
export async function aftermathSweep(check) {
  const pages = [];
  const probes = [];
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      for (const key of Object.keys(ENDING_TIER)) for (const holder of Object.keys(RIVAL_AFTERMATH)) {
        for (const halted of [true, false]) for (const shape of ['', 'l2', 'gone', 'two', 'all']) {
          for (const done of [false, true]) {
            const probe = aftermathProbe(holder, halted, shape, done);
            const lines = aftermathLines(probe, key);
            const where = key + ' ' + holder + (halted ? ' 按' : '') + (shape ? ' ' + shape : '')
              + (done ? ' 做過' : '');
            check(lines, '結算頁@' + screenW + ' ' + where);
            pages.push(squash(lines));
            probes.push(probe);
          }
        }
      }
    });
  }
  const all = pages.join('|');
  const cells = Object.values(RIVAL_AFTERMATH)
    .flatMap((house) => [...Object.values(house.l3), ...Object.values(house.l2)]);
  /* 一段的每一版：字串就是它自己；函式格照掃過的每一局解 */
  const versions = (para) => (typeof para === 'function'
    ? [...new Set(probes.flatMap((one) => [].concat(para(one))))] : [para]);
  const missing = cells
    .filter((cell) => cell.some((para) => versions(para).some((one) => !all.includes(squash([one])))))
    .map((cell) => cell.map((para) => versions(para).join('／')).join(''));
  const note = missing.length ? '✗ ' + missing.length + ' 段沒有任何一頁印得出來　' + missing.join('　')
    : '✓ ' + cells.length + ' 段都印得出來';
  return { total: cells.length, missing, note };
}

/*
 * 對手頁的四份探針。第一份四家各停在一級：Heliacal 走到第三級、Signatory 停在第二級、
 * Antecessor 第一級、長明第零級。第二份再讓 Signatory 解散。第三份 Heliacal 與 Signatory 都走到第三級、
 * 長明停在第二級（好感那一行的分母是第三級的門檻）。第四份是第一份退回能力 L0：
 * Signatory 好感底下印對齊研究上選單之前那一句（rivals.mjs 的 SIG_NOTE.before）。第五份是第三份加上
 * 對齊效率扣過（長明好感底下那一行，rivals.mjs 的 cmEffRows）。
 * 四份都帶 Heliacal 的最近一則新聞；Signatory 的那一則第一、三、四份是動態，第二份是解散那句。
 * 曙光在 sampleGame（runAudit 的那個中局狀態）裡已經揭露。
 */
function rivalProbes(sampleGame) {
  const last = { helion: { turn: 29, text: RIVAL_NEWS.helion[0][2] },
                 covenant: { turn: 30, text: RIVAL_NEWS.covenant[0][0] } };
  const tiers = { ...sampleGame, rel: { helion: 3, covenant: 2, aurelian: 1, changming: 0 }, rivalLast: last };
  const gone = { ...tiers, rivals: sampleGame.rivals.map((rival) => ({ ...rival, alive: rival.key !== 'covenant' })),
                 rivalLast: { ...last, covenant: { turn: 30, text: GONE_NEWS } } };
  const two = { ...tiers, rel: { helion: 3, covenant: 3, aurelian: 1, changming: 2 } };
  const early = { ...tiers, cap: 5 };
  const cut = { ...two, alignSeen: true, alignCut: 0.16 };
  return [tiers, gone, two, early, cut];
}

/* 在指定的終端欄數下跑 fn，跑完把 COLS 還原成原本的值。 */
async function atCols(cols, fn) {
  const was = process.env.COLS;
  process.env.COLS = String(cols);
  syncW();
  try {
    await fn();
  } finally {
    if (was === undefined) delete process.env.COLS;
    else process.env.COLS = was;
    syncW();
  }
}

/*
 * 一頁抉擇在目前終端高度下的 header。照的是 events.mjs 的 choiceEvent 組 headLines 的那幾行：
 * statusStrip 接 story（kicker、標題、本文、考據），加上 optH（選項數 + 6）放得下 termRows() - 1
 * 就用整份，放不下就是分頁之後那四行短頭（statusStrip 接空行、kicker、空行、標題）。
 * kicker 照 runPending 的組法走 followupKicker（照開局換字的那一則換，其餘讀 e.kicker）。
 */
function choiceHead(state, e) {
  const title = typeof e.t === 'function' ? e.t(state, {}) : e.t;
  const kicker = '  ' + (EC[e.color] || autoColor(e.kicker)) + C.bold + '◆ ' +
    (followupKicker(state, e) || '事件') + C.reset;
  const titleRow = '  ' + C.bold + C.Wht + title + C.reset;
  const status = statusStrip(state);
  const story = ['', kicker, '', titleRow, ''];
  for (const para of bodyOf(e.b, state, {})) for (const row of wrap(para, screenW - 6)) story.push('   ' + row);
  if (e.ref) {
    story.push('');
    for (const row of wrap('考據　' + e.ref, screenW - 8)) story.push('   ' + C.gray + row + C.reset);
  }
  const optH = e.opts.length + 6;
  if (status.length + story.length + optH <= termRows() - 1) return status.concat(story);
  return status.concat(['', kicker, '', titleRow]);
}

/*
 * 開源提案那一頁的探針，從 sampleGame 複製：四家對手與曙光的能力壓低造出領先很大那一支（dominant；跑最快的是長明，
 * 四家裡名字最寬）；同樣壓低、只讓長明停在上一代減 2 造出小幅領先那一支（narrow）；拉高造出不領先那一支。
 * 三支各配上一次選擇的四個值（第一頁不讀它）。造完讀 openSourcePage 回傳的事實，三支對不上就丟例外 ——
 * 少一支，那一支超寬就量不到。
 */
function osProbes(sampleGame) {
  const low = (changming) => ({ ...sampleGame, dawn: { ...sampleGame.dawn, cap: 40 },
    rivals: sampleGame.rivals.map((rival) => ({ ...rival, cap: rival.key === 'changming' ? changming : 30 })) });
  const lead = low(44);
  const narrow = low(sampleGame.cap - 13);
  const trail = { ...sampleGame, rivals: sampleGame.rivals.map((rival) => ({ ...rival, cap: 60 })) };
  const facts = [lead, narrow, trail].map((probe) => openSourcePage(probe, 1).fact);
  if (!facts[0].dominant || !facts[1].narrow || facts[2].dominant || facts[2].narrow) {
    throw new Error('開源提案的探針沒有造出領先很大、小幅領先與不領先三支');
  }
  const values = openSourcePage(sampleGame, 1).items.map((it) => it.value);
  return [lead, narrow, trail].flatMap((probe) => values.map((value) => ({ ...probe, osPicks: [value] })));
}

/*
 * 手寫的事件選單（有內文的抉擇頁）照遊戲帶 back，menuLines 才畫得出玩家在選項頁底下看到的那一句提示。
 * 稽核不讀鍵，叫不到它，所以什麼都不做。
 */
const noBack = async () => {};

/*
 * 第 41 條那幾頁的寬度：probe 是簽約中的那一局，46 與 98 欄各量一次，交給 check。抉擇頁量 story 與選單
 * （照遊戲帶 back，游標在第 1、第 2 項各一次）、轉了之後的兩種結果頁、不轉之後的兩種頁、自動暫停那一則接四家全名
 * （newsRows）；再在 50 列的終端量完整儀表板（對手清單帶監測格）與對手頁。
 * 第二刀：曙光計畫在監測裡的抉擇頁、轉了兩頁、不轉兩頁；演練補了與空窗兩種抉擇頁、轉晚了那一頁；
 * 按在你身上的抉擇頁與三種結果頁；簽約後對手沒凍住那一則接四家全名；退出條款那一則頂回去過的那一版；
 * 曙光監測格的儀表板與對手頁。只畫、不抽亂數。
 */
async function haltSweep(probe, check) {
  const rival = probe.rivals[0];
  const watched = { ...probe, dawnWatch: true };
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      const page = haltAskPage(probe, rival);
      check(page.story(), '第 41 條抉擇頁@' + screenW);
      for (const at of [0, 1]) check(menuLines({ ...page, back: noBack }, page.items, at), '第 41 條抉擇頁@' + screenW);
      for (const real of [true, false]) {
        const press = haltPressPage(probe, rival, { drop: 12.3, rg: 5, real });
        check(eventLines(press, probe, {}, true), '第 41 條結果頁@' + screenW);
        check(eventLines(haltHoldPage(rival, real), probe, {}, true), '第 41 條不轉@' + screenW);
      }
      for (const one of probe.rivals) {
        check(newsRows(C.gray + one.name + ' ' + HALT_AUTO_NEWS + C.reset, screenW - 8), '第 41 條自動暫停@' + screenW);
        for (const said of PUSH_NEWS[one.key]) {
          check(newsRows(C.gray + one.name + ' ' + said + C.reset, screenW - 8), '簽約後對手沒凍住@' + screenW);
        }
      }
      const dawnAsk = haltAskPage(watched, watched.dawn);
      const dawnMenu = { ...dawnAsk, back: noBack };
      check(dawnAsk.story(), '第 41 條抉擇頁(曙光)@' + screenW);
      for (const at of [0, 1]) check(menuLines(dawnMenu, dawnAsk.items, at), '第 41 條抉擇頁(曙光)@' + screenW);
      for (const real of [true, false]) {
        const press = haltPressPage(watched, watched.dawn, { drop: 12.3, rg: 5, real });
        check(eventLines(press, watched, {}, true), '第 41 條結果頁(曙光)@' + screenW);
        check(eventLines(haltHoldPage(watched.dawn, real), watched, {}, true), '第 41 條不轉(曙光)@' + screenW);
      }
      for (const seat of ['seat', 'gap']) {
        const story = haltAskPage({ ...probe, drillSeat: seat }, rival).story();
        check(story, '第 41 條抉擇頁(演練 ' + seat + ')@' + screenW);
      }
      const late = haltPressPage(probe, rival, { drop: 6.2, rg: 5, real: true, late: true });
      check(eventLines(late, probe, {}, true), '第 41 條結果頁(轉晚了)@' + screenW);
      const self = selfAskPage(probe);
      const selfMenu = { ...self, back: noBack };
      check(self.story(), '第 41 條按在你身上@' + screenW);
      for (const at of [0, 1]) check(menuLines(selfMenu, self.items, at), '第 41 條按在你身上@' + screenW);
      for (const kind of ['halted', 'forced', 'kept']) {
        const selfResult = selfResultPage(kind, { drop: 4.4, debtPart: debtDropText(30, 20.9) });
        check(eventLines(selfResult, probe, {}, true), '第 41 條按在你身上 ' + kind + '@' + screenW);
      }
      const exit = PACT_EVENTS.find((one) => one.id === 'pactExit');
      check(cellLines(exit, watched), '共管 pactExit(曙光在監測裡)@' + screenW);
      const rows = process.env.ROWS;
      process.env.ROWS = '50';
      try {
        check(header(probe), '儀表板(監測格)@' + screenW);
        for (const one of rivalPages(probe)) check(one, '對手頁(監測格)@' + screenW);
        check(header(watched), '儀表板(曙光監測格)@' + screenW);
        for (const one of rivalPages(watched)) check(one, '對手頁(曙光監測格)@' + screenW);
      } finally {
        if (rows === undefined) delete process.env.ROWS;
        else process.env.ROWS = rows;
      }
    });
  }
}

/*
 * 一位人物到來那三頁（目前的欄數）收成一份交給 check：抉擇頁（eventLines 接選單，游標停在第 1、第 2 項各一次）、
 * 收下之後那一頁（標題是原標題、內文是 after）、婉拒頁（passPage）。選項走 askItems(personItems(…))，跟遊戲同一支。
 * 三頁共用同一個 kicker 與框（帶 choiceTitle 的那一位抉擇頁與婉拒頁共用），同一行只量一次。
 */
function personPages(sampleGame, check, where, ask, taken, who) {
  const menu = { title: '你要怎麼做？', allowQuit: false, confirm: 'number', back: noBack };
  const items = askItems(personItems(who));
  const lines = [...eventLines(ask, sampleGame, {}),
    ...menuLines(menu, items, 0), ...menuLines(menu, items, 1),
    ...eventLines({ ...ask, ...taken }, sampleGame, {}, true),
    ...eventLines(passPage(ask, who), sampleGame, {}, true)];
  check([...new Set(lines)], where + '@' + screenW);
}

/*
 * 每一位人物到來那三頁的寬度（目前的欄數）：LEGENDS 13 位、開源那一格與台北那一格各兩個另一版、帶 swap 的那一位
 * 換過那一句的一版（Dean，Halvorsen 還在名冊上的局，swapPage）、瑞德、Sanjay。
 * 抉擇頁的物件照 grantLegend、checkLegend 與 dean_sanjay 的 arrive 組（考據行讀那一版的 ref，沒帶讀原本的）；
 * 收下之後那一頁照 grantLegend 與 runPending 組。
 */
function personSweep(sampleGame, check) {
  /* 帶 swap 的那幾位換那一句的局（現在只有 Dean：名冊上有 Halvorsen） */
  const met = { ...sampleGame, staff: [...sampleGame.staff, { id: 'halvorsen' }] };
  const versions = [...LEGENDS.map((legend) => [legend.id, legend, legend]),
    ...LEGENDS.filter((legend) => legend.alt && legend.alt.hangzhou)
      .map((legend) => [legend.id + ' 開源那一格', legend, legend.alt.hangzhou]),
    ...LEGENDS.filter((legend) => legend.alt && legend.alt.taipei)
      .map((legend) => [legend.id + ' 台北那一格', legend, legend.alt.taipei]),
    ...LEGENDS.filter((legend) => legend.swap)
      .map((legend) => [legend.id + ' 換一句那一局', legend, swapPage(met, legend)])];
  for (const [id, legend, page] of versions) {
    const ask = { kicker: legend.kicker, gold: !legend.always, rainbow: !!legend.always,
      title: legend.choiceTitle || page.title, body: page.body, real: !!legend.real, ref: page.ref || legend.ref,
      color: legend.always ? C.Mag : C.Grn };
    const who = { take: page.take || legend.take, pass: page.pass || legend.pass,
      declined: page.declined || legend.declined };
    personPages(sampleGame, check, '人物 ' + id, ask, { title: page.title, body: page.after }, who);
  }
  const reid = { kicker: REID.kicker, gold: true, title: REID.title, body: REID.body, ref: REID.ref, color: C.Grn };
  personPages(sampleGame, check, '人物 reid', reid, { body: REID.after }, REID);
  const sanjay = DEAN_FOLLOWUPS.dean_sanjay;
  const ask = { kicker: sanjay.kicker, gold: sanjay.gold, title: sanjay.t, body: sanjay.b, real: sanjay.real,
    ref: sanjay.ref, color: EC[sanjay.color] };
  personPages(sampleGame, check, '人物 sanjay', ask,
    { kicker: followupKicker(sampleGame, sanjay), body: sanjay.after }, sanjay);
}

/* 開源提案三頁的寬度：46 與 98 欄 × 第 1~3 次 × 每一份探針，story 每一行與選單（游標在每一項各一次）交給 check。 */
async function osSweep(probes, check) {
  const menu = { title: '你要怎麼回應？', allowQuit: false, confirm: 'number', back: noBack };
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      for (const n of [1, 2, 3]) for (const probe of probes) {
        const page = openSourcePage(probe, n);
        check(page.story, '開源提案第 ' + n + ' 次');
        for (let at = 0; at < page.items.length; at++) {
          check(menuLines(menu, page.items, at), '開源提案第 ' + n + ' 次');
        }
      }
    });
  }
}

/*
 * 開源提案第 n 次那一頁在目前欄數下的高度，取每一份探針裡最高的。算法是 openSourceEvent 判斷要不要先翻頁的
 * 那一條：statusStrip 的行數 ＋ story 行數 ＋ 選項數 ＋ 6。
 */
const osHeight = (probes, n) => Math.max(...probes.map((probe) => {
  const page = openSourcePage(probe, n);
  return statusStrip(probe).length + page.story.length + page.items.length + 6;
}));

/*
 * --audit 的回聲探針要當成「選過」的全部 id：小事件、連鎖、共管事件、金框、對手升級格與拜訪格。
 * 池子在呼叫的那一刻才讀，因為 registry.mjs 是在載入之後才把擴充包併進 MINOR、CHAINS 與 HISTORICS。
 * 加一個本文會讀 chose() 的池，要加在這裡。
 */
export const echoIds = () => [...MINOR, ...CHAINS, ...PACT_EVENTS, ...HISTORICS, ...RIVAL_EVENTS, ...RIVAL_VISITS]
  .map((entry) => entry.id).filter(Boolean);

/*
 * FLAVOR 裡讀開局的那幾則：開源那一家民意與就緒都高（好側）或民意低（壞側）的狀態抽得到、
 * 同一個狀態換成車庫那一格就抽不到的每一則。
 */
function hangzhouFlavor(hz) {
  const good = { ...hz, origin: 'hangzhou', mood: 90, align: hz.cap };
  const bad = { ...hz, origin: 'hangzhou', mood: 20 };
  const reads = (entry, st) => !!(entry.when && entry.when(st));
  const onlyHere = (entry, st) => reads(entry, st) && !reads(entry, { ...st, origin: 'garage' });
  return FLAVOR.filter((entry) => onlyHere(entry, good) || onlyHere(entry, bad));
}

/*
 * 開源那一家自己的業界動態與三拍，在目前的欄數量一次：讀開局的每一則 FLAVOR 與三拍的三則新聞版照 publicTick
 * 推的形狀（灰字）走 newsRows，三拍三頁走 eventLines（沒有選項、沒有框的那一種，組頁是 osBeatPage）；
 * 社群回饋每一頁同一種畫法（組頁是 communityPage，效果行在 state 的淺拷貝上跑出來），新聞版跟三拍的一起量。
 */
function hangzhouNews(hz, check) {
  /* 讀紅隊做過沒有的那幾則（memory.mjs 的 rtDone）兩種局各量一次；兩種一樣的只量一次 */
  const rtOf = (redteam) => ({ ...hz, acts: { ...hz.acts, redteam } });
  const said = hangzhouFlavor(hz).flatMap((entry) => [flavorText(rtOf(1), entry), flavorText(rtOf(0), entry)]);
  const lines = [...new Set(said)].concat(OS_BEATS.hangzhou.map((beat) => beat.news),
    COMMUNITY.hangzhou.map((page) => page.news));
  for (const text of lines) check(newsRows(C.gray + text + C.reset, screenW - 8), '開源那一家的業界動態@' + screenW);
  for (let k = 1; k <= OS_BEATS.hangzhou.length; k++) {
    check(eventLines(osBeatPage(hz, k), hz, {}, true), '開源那一家的三拍第 ' + k + ' 頁@' + screenW);
  }
  for (let k = 1; communityPage(hz, k); k++) {
    check(eventLines(communityPage(hz, k), hz, {}, true), '開源那一家的社群回饋第 ' + k + ' 頁@' + screenW);
  }
}

/*
 * 開局選單與開場那一頁裡隨開局變的部分。選單照 intro.mjs 的 setup()：header 同一份，項目是同一支 originItems()
 * （label、tag、hint；tag 兩行的那一格選中時畫兩行，帶 hint 的那一格名字右邊多一句）；標題與說明兩行每一格相同，
 * menuLines 用 fit 截在欄寬內。開場那一頁照 intro() 的 kicker、標題與第一段（那一格的 openingLine）。
 */
const originMenu = () => ({ header: () => [''], allowQuit: false, items: originItems() });
const introHead = (fresh) => ({ kicker: dateStr(fresh), title: fresh.company,
  body: [openingLine(COMPANY_BY_KEY[fresh.origin])], color: C.Cyn });

/*
 * 開源那一家的灰項說明：出口管制照能力分七層（跟通用那一條同一組切點）；weights_petition 第 2、3 項、
 * oss_catchup 第 3 項與 open_weights_hearing 第 3 項照公司地位切在 3。行動選單在出口管制每一層的能力各畫一次，
 * 那三則的選單在這幾階各畫一次，每一層至少畫到一次。
 */
const HZ_STAGES = [2, 4, 5];

/*
 * 開源那一家的行動選單在出口管制每一層的能力各畫一次（游標停在出口管制灰項上，畫法是 runAudit 的 menuAt），
 * 三則共用事件的四個灰項（[事件, 第幾項（0 起）]，游標停在那一項上）在 HZ_STAGES 每一階各畫一次。
 * 出口管制每一層、另外四個灰項的兩層都要畫到，少一層就丟例外。
 */
function hangzhouLayers(hz, menuAt, check) {
  const choice = { title: '你要怎麼做？', confirm: 'number', allowQuit: false, back: noBack };
  /** @type {[string, number][]} */
  const greys = [['weights_petition', 1], ['weights_petition', 2], ['oss_catchup', 2], ['open_weights_hearing', 2]];
  const caps = ACTION_EXPORT.barred.hangzhou.tiers;
  const tags = new Set();
  for (const cap of caps) {
    const probe = { ...hz, cap };
    const items = actionItems(probe);
    const at = items.findIndex((it) => it.value === 'export');
    tags.add(JSON.stringify(items[at].tag));
    check(menuAt(probe, items, at), '開源選單（能力 ' + cap + '）@' + screenW);
  }
  for (const stage of HZ_STAGES) {
    const probe = { ...hz, stage };
    for (const [id, nth] of greys) {
      const opts = optionItems(probe, MINOR.find((e) => e.id === id));
      tags.add(JSON.stringify(opts[nth].tag));
      check(menuLines(choice, opts, nth),
        '開源那一家 ' + id + ' 第 ' + (nth + 1) + ' 項（地位 ' + stage + '）@' + screenW);
    }
  }
  if (tags.size !== caps.length + 8) throw new Error('開源那一家的五個灰項沒有每一層說明都畫到');
}

/*
 * 開源那一家的公司地位（名字照開局換）與算力說明，在目前的欄數量一次：階 0~6 的 header 與 statusStrip；
 * 升階那一頁階 1~6（從前一階升上來，組頁是 opinion.mjs 的 stagePage，不含效果行）走 eventLines
 * （沒有選項、沒有框的那一種），外加任兩階（前 < 後）的 kicker 那一行；
 * 行動選單游標停在「擴建算力叢集」，能力 0、10、…、90 各一次（這一格那一條說明一級一層）。
 */
function hangzhouStages(hz, menuAt, check) {
  for (let st = 0; st < STAGES.length; st++) {
    const probe = { ...hz, stage: st };
    check(header(probe), '開源那一家的儀表板（地位 ' + st + '）@' + screenW);
    check(statusStrip(probe), '開源那一家的狀態條（地位 ' + st + '）@' + screenW);
    for (let prev = 0; prev < st; prev++) {
      check(['  ' + stagePage(probe, prev, st).kicker],
        '開源那一家升階頁的 kicker（' + prev + ' → ' + st + '）@' + screenW);
    }
    if (st > 0) {
      check(eventLines(stagePage(probe, st - 1, st), probe, {}, true), '開源那一家的升階頁第 ' + st + ' 階@' + screenW);
    }
  }
  for (let cap = 0; cap < 100; cap += 10) {
    const probe = { ...hz, cap };
    const items = actionItems(probe);
    check(menuAt(probe, items, items.findIndex((it) => it.value === 'compute')),
      '開源那一家的算力說明（能力 ' + cap + '）@' + screenW);
  }
}

/*
 * 開源那一格換了地域字與自己那一版的每一處，在目前的欄數量一次（hz 是這一格的中局狀態）：作證第一次與白皮書的
 * 結算句（logRows）、公開呼籲選單（游標停在作證）；talkTheirAsk、talkDefense、pactDomestic 整頁與選單（游標停在
 * 第一項）；批准程序兩池換過字的那兩句；普查那一頁；讀開局換字的業界動態（flavorText，newsRows）；lawsuit、
 * cov_visit2、輿論換了字的那兩則（員工連署、勝選政見）、外洩頁、曙光第三份簡報的標題與內文、吹哨者兩頁；
 * neighbor_hum（游標停在第三項）、state_vs_fed、state_patchwork、ratepayer、court_cites、campus_lease（游標停在
 * 第三項）；電網那一則重大災難；persuasion 好的那一版；first_document；第 2 階還沒答過開源提案的升階頁。
 * 回聲讀 chose 的那幾則用 echoed（state_patchwork 選第 1 項、resume_screen 演過），印得出換字的那幾行。
 * 地域字補遺那幾處見 hangzhouRegional。只畫、不抽亂數。
 */
function hangzhouWords(hz, check) {
  const choice = { title: '你要怎麼做？', confirm: 'number', allowQuit: false, back: noBack };
  const echoed = { ...hz, chose: { ...hz.chose, state_patchwork: 0, resume_screen: 0 } };
  /** @type {[any[], string, number][]} */
  const pages = [[TALK_EVENTS, 'talkTheirAsk', 0], [TALK_EVENTS, 'talkDefense', 0], [PACT_EVENTS, 'pactDomestic', 0],
    [CHAINS, 'lawsuit', 0], [RIVAL_VISITS, 'cov_visit2', 0], [MINOR, 'neighbor_hum', 2], [MINOR, 'state_vs_fed', 0],
    [MINOR, 'state_patchwork', 0], [MINOR, 'ratepayer', 0], [MINOR, 'court_cites', 0], [MINOR, 'campus_lease', 2],
    [HISTORICS, 'computeCensus', -1], [SECRETS, 'first_document', -1]];
  for (const [pool, id, at] of pages) {
    const e = pool.find((one) => one.id === id);
    check(cellLines(e, echoed), '開源那一家的字 ' + id + '@' + screenW);
    if (at >= 0) check(menuLines(choice, optionItems(echoed, e), at), '開源那一家的字 ' + id + ' 選單@' + screenW);
  }
  for (const id of ['whistleblower_returns', 'whistleblower_ally']) {
    check(cellLines(CHAIN_FOLLOWUPS[id], hz), '開源那一家的字 ' + id + '@' + screenW);
  }
  const ratify = accordPhase(75);
  const said = ['  ' + testifyLine({ ...hz, testified: 1 }, 60), paperLine(hz),
    '  ' + phaseLine(hz, ratify, ratify.win[0]), '  ' + phaseLine(hz, ratify, ratify.fail[1])];
  for (const line of said) check(logRows(line, screenW - 5), '開源那一家的結算句@' + screenW);
  const appeal = appealPage(hz);
  check(menuLines(appeal, appeal.items, 1), '開源那一家的公開呼籲@' + screenW);
  const garage = { ...hz, origin: 'garage' };
  for (const f of FLAVOR.filter((one) => flavorText(hz, one) !== flavorText(garage, one))) {
    check(newsRows(C.gray + flavorText(hz, f) + C.reset, screenW - 8), '開源那一家換字的業界動態@' + screenW);
  }
  const differs = (one) => publicTitle(hz, one) !== one.t ||
    bodyOf(one.b, hz, {}).join() !== bodyOf(one.b, garage, {}).join();
  for (const one of PUBLIC_EVENTS.filter(differs)) {
    check(cellLines({ title: publicTitle(hz, one), b: one.b }, hz), '開源那一家的輿論@' + screenW);
  }
  const grid = INCIDENTS[3].find((one) => bodyOf(one.b, hz, {}).join() !== bodyOf(one.b, garage, {}).join());
  check(cellLines(grid, hz), '開源那一家的電網事故@' + screenW);
  check(eventLines(leakPage(hz, 2), hz, {}, true), '開源那一家的外洩頁@' + screenW);
  const dawn = dawnReportPage(hz, 3);
  check(cellLines({ title: dawn.title, body: dawn.body }, hz), '開源那一家的曙光第三份簡報@' + screenW);
  const persuasion = milestonePage(hz, MILESTONES.find((one) => one.key === 'persuasion'), false);
  check(cellLines({ title: persuasion.title, body: persuasion.body }, hz), '開源那一家的 persuasion@' + screenW);
  const unopened = { ...hz, stage: 2, osPicks: [] };
  check(eventLines(stagePage(unopened, 1, 2), unopened, {}, true), '開源那一家第 2 階還沒答過開源提案@' + screenW);
}

/*
 * 地域字補遺那幾處開源那一格的字，在目前的欄數量一次（hz 是這一格的中局狀態）：遊說與公開呼籲的行動選單（能力 25、75，
 * 游標停在那一項，畫法是 runAudit 的 menuAt）；後渠道接觸談砸那一句（logRows）；那十七則的整頁與選單（游標停在換了字的
 * 那一項），回聲讀的選擇分兩份、互斥的那幾條各在一份；town_deal_leaks 整頁與選單、town_votes_yes 那一頁（kicker 照
 * runPending 的組法）、回報 g2、L1 的世界反應怕的那一版、共管季末新聞第 1 句（newsRows）。輿論第 2 則與兩則業界動態
 * 在 hangzhouWords。只畫、不抽亂數。
 */
function hangzhouRegional(hz, menuAt, check) {
  const choice = { title: '你要怎麼做？', confirm: 'number', allowQuit: false, back: noBack };
  const acted = { ...hz, acts: { ...hz.acts, lobby: 2 } };
  const echoes = [
    { ...acted, chose: { ...hz.chose, senator_visit: 0, ratepayer: 2, town_water: 0, api_distill: 1, grid_curtail: 1,
      neighbor_hum: 2, robocall: 0, deepfake_ceo: 1 } },
    { ...acted, chose: { ...hz.chose, town_water: 2, robocall: 2, deepfake_ceo: 2 } },
  ];
  /** @type {[any[], string, number][]} */
  const pages = [[MINOR, 'senator_visit', 0], [MINOR, 'town_water', 0], [MINOR, 'state_vs_fed', 0],
    [MINOR, 'mock_hearing', 0], [MINOR, 'campus_lease', 0], [MINOR, 'open_weights_hearing', 0],
    [MINOR, 'state_patchwork', 2], [MINOR, 'grid_curtail', 0], [MINOR, 'election_ops', 0],
    [CHAINS, 'datacenter_town', 1], [MINOR, 'robocall', 0], [MINOR, 'catchphrase_meme', 0],
    [TALK_EVENTS, 'talkLeak', 0], [MINOR, 'deepfake_ceo', 2], [MINOR, 'celeb_voice', 2], [MINOR, 'ratepayer', 2],
    [HISTORICS, 'quietHours', -1]];
  for (const probe of echoes) {
    for (const [pool, id, at] of pages) {
      const e = pool.find((one) => one.id === id);
      check(cellLines(e, probe), '開源那一家的地域字 ' + id + '@' + screenW);
      if (at >= 0) check(menuLines(choice, optionItems(probe, e), at), '開源那一家的地域字 ' + id + ' 選單@' + screenW);
    }
  }
  for (const [id, cap] of [['lobby', 25], ['appeal', 75]]) {
    const probe = { ...hz, cap };
    const items = actionItems(probe);
    const at = items.findIndex((it) => it.value === id);
    if (at < 0) throw new Error('開源那一家能力 ' + cap + ' 的行動選單上沒有 ' + id);
    check(menuAt(probe, items, at), '開源那一家的行動選單 ' + id + '@' + screenW);
  }
  const back = accordPhase(0);
  check(logRows('  ' + phaseLine(hz, back, back.fail[1]), screenW - 5), '開源那一家的後渠道結算句@' + screenW);
  const deal = CHAIN_FOLLOWUPS.town_deal_leaks;
  check(cellLines(deal, hz), '開源那一家的地域字 town_deal_leaks@' + screenW);
  check(menuLines(choice, optionItems(hz, deal), 0), '開源那一家的地域字 town_deal_leaks 選單@' + screenW);
  const yes = CHAIN_FOLLOWUPS.town_votes_yes;
  const votes = { kicker: followupKicker(hz, yes), title: yes.t(hz, {}), body: yes.b, color: EC[yes.color] };
  check(eventLines(votes, hz, {}, true), '開源那一家的地域字 town_votes_yes@' + screenW);
  check(cellLines(GRACE_CHAIN.find((one) => one.key === 'g2'), hz), '開源那一家的回報 g2@' + screenW);
  const level = { title: LEVEL_REACTIONS[1].t, body: levelBody(hz, 1, true) };
  check(cellLines(level, hz), '開源那一家的 L1 世界反應@' + screenW);
  const setback = C.gray + '共管協議 -5　' + setbackLine(hz, ACCORD_SETBACK[0]) + C.reset;
  check(newsRows(setback, screenW - 8), '開源那一家的共管季末新聞@' + screenW);
}

/*
 * 開源那一家（key hangzhou）的那幾頁，46 與 98 欄各量一次；hz 是 runAudit 那個中局狀態（曙光已揭露）換成這一格。
 * 灰項的那兩種選單見 hangzhouLayers，業界動態與三拍見 hangzhouNews，公司地位的名字、升階頁與算力說明見
 * hangzhouStages，換了地域字與自己那一版的每一處見 hangzhouWords 與 hangzhouRegional；另外是曙光第一份簡報、
 * 兩位傳奇這一格那一頁的金框標題、內文與考據、開局選單（四格，游標在每一格）與開場那一頁（四格）。
 * 開源提案三頁併在 runAudit 的 osProbes 裡。回傳 hz 那一階的行動選單與出口管制的位置，給高度那一段用。
 */
async function hangzhouSweep(hz, menuAt, check) {
  const items = actionItems(hz);
  const at = items.findIndex((it) => it.value === 'export');
  const origins = originMenu();
  const legends = LEGENDS.filter((one) => one.alt && one.alt.hangzhou);
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      hangzhouLayers(hz, menuAt, check);
      hangzhouStages(hz, menuAt, check);
      hangzhouNews(hz, check);
      hangzhouWords(hz, check);
      hangzhouRegional(hz, menuAt, check);
      check(eventLines(dawnReportPage(hz, 1), hz, {}, true), '開源那一家的曙光第一份簡報@' + screenW);
      for (const legend of legends) {
        check(goldBox(['★  ' + legend.alt.hangzhou.title], '  '), '開源那一家的傳奇標題@' + screenW);
        const page = [];
        for (const para of legend.alt.hangzhou.body) for (const row of wrap(para, screenW - 6)) page.push('   ' + row);
        for (const row of wrap('考據　' + legend.ref, screenW - 8)) page.push('   ' + C.gray + row + C.reset);
        check(page, '開源那一家的傳奇 ' + legend.id + '@' + screenW);
      }
      for (let pick = 0; pick < origins.items.length; pick++) {
        check(menuLines(origins, origins.items, pick), '開局選單@' + screenW);
      }
      for (const co of COMPANIES) {
        const fresh = newGame(co, DIFFS.normal);
        check(eventLines(introHead(fresh), fresh, {}, true), '開場 ' + co.key + '@' + screenW);
      }
    });
  }
  return { items, at };
}

/*
 * 台北那一格的行動選單（tp 是 runAudit 那個中局狀態換成這一格，錢給夠）：擴建算力叢集的四條（證明之前、接受第一期、
 * 接受第二期、拒絕第一期）能力 0、10、…、90 各畫一次、游標停在擴建；能力 0、10 游標各停在訓練、募資、招募
 * （招募的短說明證明之前換一句）；偷情報與出口管制兩個灰項照各自 barred.taipei 的 tiers，每一層的能力各畫一次、
 * 游標停在灰項上（層數讀 tiers、不手寫，跟開源那一家出口管制的 hangzhouLayers 同一型），少一層就丟例外。
 * 46 與 98 欄各一次。匯出給 origin-gates.test.mjs 的 G21 數層數。
 */
export async function taipeiActSweep(tp, menuAt, check) {
  const rich = { ...tp, money: 9e9 };
  const greys = ['espionage', 'export'].map((id) => [id, ACTIONS.find((a) => a.id === id).barred.taipei.tiers]);
  const greyTags = new Set();
  /** @type {[string, object][]} */
  const worlds = [['證明之前', {}], ['接受第一期', { taipeiPhase: 1 }], ['接受第二期', { taipeiPhase: 2 }],
    ['拒絕第一期', { taipeiDeclined: 1 }]];
  const tags = new Set();
  const draw = (probe, id, where) => {
    const items = actionItems(probe);
    const at = items.findIndex((it) => it.value === id);
    if (at < 0) throw new Error('台北的行動選單上沒有 ' + id);
    if (id === 'compute' && probe.cap === 40) tags.add(JSON.stringify(items[at].tag));
    if (greys.some(([grey]) => grey === id)) greyTags.add(id + ' ' + JSON.stringify(items[at].tag));
    check(menuAt(probe, items, at), where + '@' + screenW);
  };
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      for (const [who, over] of worlds) for (let cap = 0; cap < 100; cap += 10) {
        draw({ ...rich, ...over, cap }, 'compute', '台北的算力說明（' + who + '，能力 ' + cap + '）');
      }
      for (const cap of [0, 10]) for (const id of ['train', 'raise', 'hire']) {
        draw({ ...rich, cap }, id, '台北的 ' + id + '（能力 ' + cap + '）');
      }
      for (const [id, caps] of greys) for (const cap of caps) {
        draw({ ...rich, cap }, id, '台北的 ' + id + ' 灰項（能力 ' + cap + '）');
      }
    });
  }
  if (tags.size !== worlds.length) throw new Error('台北的四條算力說明在能力 40 沒有各畫到一條：' + tags.size);
  const layers = greys.reduce((n, [, caps]) => n + caps.length, 0);
  if (greyTags.size !== layers) throw new Error('台北的兩個灰項沒有每一層說明都畫到：' + greyTags.size + '／' + layers);
}

/*
 * 台北那一格證明之前的招募（tp 的 taipeiPhase 是 0）：招募選單（三位都在名單上、三位都招過的兩種，游標在每一項）、
 * 三位各自的主動來信、行動選單游標停在招募研究員（能力 0、10、20、30 各一次，台北那一條說明一級一層），
 * 46 與 98 欄各一次。組頁走 roster.mjs 的 hirePage、recruitPage 與 loop.mjs 的 actionItems。
 */
async function taipeiHireSweep(tp, menuAt, check) {
  const rich = { ...tp, money: 9e9 };
  const full = { ...rich, staff: TAIPEI_ROSTER.map((one) => ({ ...one })) };
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      for (const [who, probe] of [['三位都在', rich], ['三位都招過', full]]) {
        const page = hirePage(probe);
        for (let i = 0; i < page.items.length; i++) {
          check(menuLines(page, page.items, i), '台北招募選單' + who + '@' + screenW);
        }
      }
      for (const member of TAIPEI_ROSTER) {
        const offer = recruitPage(rich, member);
        check(menuLines(offer, offer.items, 0), '台北主動來信 ' + member.id + '@' + screenW);
      }
      for (const cap of [0, 10, 20, 30]) {
        const probe = { ...rich, cap };
        const items = actionItems(probe);
        const at = items.findIndex((it) => it.value === 'hire');
        check(menuAt(probe, items, at), '台北的招募說明（能力 ' + cap + '）@' + screenW);
      }
    });
  }
}

/*
 * 台北那一格自己那幾格字，46 與 98 欄各一次：讀開局的業界動態（證明之前、證明之後的狀態各收一次，同一個狀態換成
 * 車庫就抽不到的每一則，照 publicTick 推的形狀走 newsRows）、神諭三頁命名之前那一段（ORACLE_ORIGIN_PARA 每一個開局
 * 各量一次，開源那一格那一段也在這裡量；內文一行一段，跟傳奇內文同一種量法）、給了台北自己那一版的地域字那幾頁
 * （cellLines），與熱浪、傍晚降載、電費帳單三則：上游 grid_curtail 三種選擇各畫一次（標題、內文與回聲、考據，
 * 每一個游標位置的選單）；九份指引那一則：電費帳單三種選擇各畫一次整頁（讀電費帳單的兩支回聲）。只畫、不抽亂數。
 */
async function taipeiWordSweep(tp, check) {
  const sides = [{ ...tp, taipeiPhase: 0, taipeiDeclined: 0, mood: 90, align: tp.cap }, { ...tp, taipeiPhase: 1, mood: 20 }];
  const onlyHere = (entry, st) => !!(entry.when && entry.when(st) && !entry.when({ ...st, origin: 'garage' }));
  const drawn = new Set();
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      for (const st of sides) for (const entry of FLAVOR.filter((one) => onlyHere(one, st))) {
        drawn.add(entry);
        check(newsRows(C.gray + flavorText(st, entry) + C.reset, screenW - 8), '台北的業界動態@' + screenW);
      }
      for (const [origin, paras] of Object.entries(ORACLE_ORIGIN_PARA)) {
        const rows = [];
        for (const para of paras) for (const row of wrap(para, screenW - 6)) rows.push('   ' + row);
        check(rows, '神諭那一段（' + origin + '）@' + screenW);
      }
      check(cellLines(SECRETS.find((one) => one.id === 'first_document'), tp), '台北的第一份文件@' + screenW);
      for (const id of ['grid_curtail', 'curtailment', 'ratepayer']) {
        const e = MINOR.find((one) => one.id === id);
        for (let k = 0; k < 3; k++) {
          const st = { ...tp, chose: { ...tp.chose, grid_curtail: k } };
          const where = '台北的 ' + id + '（上游選第 ' + (k + 1) + ' 項）';
          check(cellLines(e, st), where + '@' + screenW);
          const items = optionItems(st, e);
          for (let i = 0; i < items.length; i++) {
            check(menuLines({ title: '你要怎麼做？' }, items, i), where + ' 選單@' + screenW);
          }
        }
      }
      const patch = MINOR.find((one) => one.id === 'state_patchwork');
      for (let k = 0; k < 3; k++) {
        check(cellLines(patch, { ...tp, chose: { ...tp.chose, ratepayer: k, resume_screen: 0 } }),
          '台北的 state_patchwork（電費帳單選第 ' + (k + 1) + ' 項）@' + screenW);
      }
    });
  }
  if (drawn.size !== 18) throw new Error('台北那一組業界動態沒有每一則都畫到：' + drawn.size);
}

/* 台北那一組地位名：每一階的兩種標題列、任兩階（前 < 後）的 kicker、升階頁（不含效果行），目前的欄數 */
function taipeiStages(tp, check) {
  for (let st = 0; st < STAGES.length; st++) {
    const probe = { ...tp, stage: st };
    check(header(probe), '台北的儀表板（地位 ' + st + '）@' + screenW);
    check(statusStrip(probe), '台北的狀態條（地位 ' + st + '）@' + screenW);
    for (let prev = 0; prev < st; prev++) {
      check(['  ' + stagePage(probe, prev, st).kicker], '台北升階頁的 kicker（' + prev + ' → ' + st + '）@' + screenW);
    }
    if (st > 0) {
      check(eventLines(stagePage(probe, st - 1, st), probe, {}, true), '台北的升階頁第 ' + st + ' 階@' + screenW);
    }
  }
}

/*
 * 台北那一格（tp 是 runAudit 那個中局狀態換成這一格）：自己的兩期的抉擇頁（游標在每一項）、接受之後的金框、
 * 拒絕第一期的結果頁（組頁是 storylines/taipei.mjs 的 taipeiAskPage、taipeiGoldPage、taipeiDeclinePage）；
 * 陸續交貨那一句（economy.mjs 的 BUILD_NEWS 台北那一組，照 runBuildQueue 推的形狀）與第二期之後錢是負的那一句
 * （TAIPEI_BROKE_WARN，照 decayQuarter 推的形狀），兩種都走 newsRows；地位名（taipeiStages）；兩位傳奇台北版的
 * 標題與內文（抉擇、收下、婉拒那三頁由 personSweep 量）。46 與 98 欄各一次。
 */
async function taipeiSweep(tp, check) {
  const legends = LEGENDS.filter((one) => one.alt && one.alt.taipei);
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      for (const phase of [1, 2]) {
        const ask = taipeiAskPage(tp, phase);
        const menu = { ...ask, header: () => statusStrip(tp) };
        for (let i = 0; i < ask.items.length; i++) {
          check(menuLines(menu, ask.items, i), '台北第 ' + phase + ' 期抉擇頁@' + screenW);
        }
        check(eventLines(taipeiGoldPage(tp, phase, 18), tp, {}, true), '台北第 ' + phase + ' 期金框@' + screenW);
      }
      check(eventLines(taipeiDeclinePage(tp, tp.rivals[0]), tp, {}, true), '台北拒絕第一期@' + screenW);
      for (const said of BUILD_NEWS.taipei) {
        check(newsRows(C.gray + said + '3。' + C.reset, screenW - 8), '台北陸續交貨@' + screenW);
      }
      check(newsRows(C.Red + TAIPEI_BROKE_WARN + C.reset, screenW - 8), '台北錢為負那一句@' + screenW);
      taipeiStages(tp, check);
      for (const legend of legends) {
        check(goldBox(['★  ' + legend.alt.taipei.title], '  '), '台北的傳奇標題@' + screenW);
        const rows = [];
        for (const para of legend.alt.taipei.body) for (const row of wrap(para, screenW - 6)) rows.push('   ' + row);
        check(rows, '台北的傳奇 ' + legend.id + '@' + screenW);
      }
    });
  }
}

/*
 * 業界安全協定的結算句。除了失敗句梯子（匯出的，每一格 × 四家的短名直接叫），字只寫在 actions.mjs 裡，
 * 所以在 sampleGame 的拋棄式副本上真的跑一次 run()，收那一次 say 的每一句。四家都在第三級：簽的是四家（不擲骰），
 * 破局時沒有家可以退出（印不點名的那一句）。談成與破局只差 chance(成功率) 那一次：種子 1 的第一個 rand()
 * 是 0.1767，低於成功率的底 0.22，一定談成；種子 30 的是 0.9321，高於上限 0.85，一定破局。
 */
function treatySays(sampleGame) {
  const treaty = ACTIONS.find((action) => action.id === 'treaty');
  const runOnce = (seed, over) => {
    const probe = { ...JSON.parse(JSON.stringify(sampleGame)),
      rel: { helion: 3, changming: 3, aurelian: 3, covenant: 3 }, log: [], ...over };
    seedRng(seed);
    try { treaty.run(probe); } finally { unseedRng(); }
    return probe.log;
  };
  const shorts = sampleGame.rivals.map((rival) => rival.name.split(' ')[0]);
  return [...TREATY_BREAKS.flatMap((grid) => shorts.map((who) => grid(who))),
    ...runOnce(30, {}), ...runOnce(1, { treatySigned: true }), ...runOnce(1, {})];
}

/*
 * 業界安全協定，46 與 98 欄各量一次；sampleGame 是 runAudit 那個中局狀態（世界 L2 以上，那一項在選單上）。
 * 兩張行動選單的游標都停在那一項上，錢都給足：破局冷卻中那一份灰的理由要是冷卻、不是資金不足，
 * 簽成之後那一份是同一項的第二種形狀（名字、短說明與兩行說明；付不起的話短說明畫不出來）。
 * 結算句見 treatySays，每一句走 logRows。
 */
async function treatySweep(sampleGame, menuAt, check) {
  const cooling = { ...sampleGame, money: 9e9, treatyCd: 3 };
  const coolItems = actionItems(cooling);
  const signed = { ...sampleGame, money: 9e9, treatySigned: true };
  const keepItems = actionItems(signed);
  const treatyAt = (items) => items.findIndex((it) => it.value === 'treaty');
  const lines = treatySays(sampleGame);
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      check(menuAt(cooling, coolItems, treatyAt(coolItems)), '協定冷卻選單@' + screenW);
      check(menuAt(signed, keepItems, treatyAt(keepItems)), '維持協定選單@' + screenW);
      for (const line of lines) check(logRows(line, screenW - 5), '協定結算句@' + screenW);
    });
  }
}

/* 四位真實人物在時間線上那一筆：real 的彩虹框（Jeff Dean）與三個 real 的金框，字讀 advisorTl 與頭銜 */
const realTimeline = () => REAL_LEGENDS.map((legend) => ({ y: 2033, q: 2, kind: legend.always ? 'rainbow' : 'legend',
  text: legend.advisorTl, note: legend.m.honor, real: true }));

/* 真實人物的名冊那一筆（m 的複本）；loyal 版是掩蓋兩次就走的那一種 */
const advisorOf = (id) => ({ ...REAL_LEGENDS.find((legend) => legend.id === id).m });
const loyalOf = (member) => ({ ...member, loyal: true, sinceCoverups: 0 });

/*
 * 結局頁「你沒有走到的那些」念到兩位真人：條件欄位壓到底，除了 Hinton 與 Hassabis 其餘都記成成立過；
 * 歷史級全部記成看過，這一份只畫傳奇那一段（歷史級那一段由「結局頁」那幾份量）。
 */
function endingWithAdvisors() {
  const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  Object.assign(state, { cap: 0, align: 0, compute: 0, talent: 0, mood: 0, trust: 0, reg: 0, accord: 0,
    turn: 0, stage: 0, goodMilestones: 0, staff: [], debt: 100 });
  for (const who of [...LEGENDS, REID]) {
    if (who.id !== 'hinton' && who.id !== 'hassabis') state.legendReady[who.id] = true;
  }
  for (const historic of HISTORICS) state.seen[historic.id] = true;
  return state;
}

/*
 * 真實人物（顧問）的那幾個畫面，在目前的欄數量一次，各自用一份 sampleGame 的複本（不動 sampleGame）：
 * 名冊頁（一位研究員、兩位顧問、一位已結束合作的顧問、一位已離職的研究員；同一份拿掉兩位現任顧問，
 * 顧問那一段只剩結束合作的那一位）、三種離職頁（只有研究員、只有顧問、
 * 兩種都有）、「Dean 說」那一行在的儀表板（語錄池每一句各畫一次）、結局頁念到兩位真人的那一段，
 * 以及時間線上 real 的列：離職頁（顧問一位一筆）、Sanjay 合作的那一筆（照 runPending 的組法）與人才虹吸（tickEconomy）各自記下的，
 * 這幾筆排成的一頁（頂上一行聲明），與人才虹吸推的那幾則（帶 real）的季報業界動態（頂上一行聲明）。
 * 會抽亂數的那幾支先上種子、跑完還原。
 */
async function advisorSweep(sampleGame, check) {
  const copy = () => JSON.parse(JSON.stringify(sampleGame));
  const rows = [];
  const lostStaff = [{ ...advisorOf('hinton'), wentTo: sampleGame.rivals[0].name },
                     { ...ROSTER[1], wentTo: sampleGame.rivals[1].name }];
  const rosters = [['顧問', [{ ...ROSTER[0] }, advisorOf('jdean'), advisorOf('hassabis')]],
    ['只有結束合作的顧問', [{ ...ROSTER[0] }]]];
  for (const [kind, staff] of rosters) {
    capBegin();
    await rosterScreen({ ...copy(), staff, lostStaff });
    check(capEnd(null), '名冊頁（' + kind + '）@' + screenW);
  }
  const leaving = [['研究員', [loyalOf(ROSTER[0])]],
    ['顧問', [loyalOf(advisorOf('jdean')), loyalOf(advisorOf('hinton'))]],
    ['兩種都有', [loyalOf(ROSTER[0]), loyalOf(advisorOf('jdean'))]]];
  for (const [kind, staff] of leaving) {
    const probe = { ...copy(), staff, lostStaff: [], coverups: 2, timeline: [] };
    seedRng(20260919);
    capBegin();
    try {
      await checkDefection(probe);
    } finally {
      check(capEnd(null), '離職頁（' + kind + '）@' + screenW);
      unseedRng();
    }
    rows.push(...probe.timeline);
  }
  const dash = { ...copy(), deanSiphon: true };
  for (const quote of DEAN_QUOTES) check(header({ ...dash, deanQuip: quote }), '儀表板（Dean 說）@' + screenW);
  seedRng(20260919);
  try { check(missedLines(endingWithAdvisors()), '結局頁念到真人@' + screenW); } finally { unseedRng(); }
  /* Sanjay 那一筆照 runPending 收下那一支記的組（--audit 不讀鍵，跑 runPending 會停在他的抉擇頁） */
  const sanjay = { ...copy(), timeline: [] };
  const followup = DEAN_FOLLOWUPS.dean_sanjay;
  seedRng(20260919);
  try { tl(sanjay, 'chain', followup.t, followup.fx(sanjay), !!followup.real); } finally { unseedRng(); }
  rows.push(...sanjay.timeline);
  const news = [];
  for (let seed = 1; seed <= 200 && !rows.some((entry) => entry.kind === 'staff'); seed++) {
    const probe = { ...copy(), deanSiphon: true, staff: [advisorOf('jdean')], news: [], timeline: [] };
    seedRng(seed);
    try { tickEconomy(probe); } finally { unseedRng(); }
    rows.push(...probe.timeline.filter((entry) => entry.real));
    news.push(...probe.news.filter((item) => item.real));
  }
  for (const entry of rows) check(tlEntryLines(entry), '時間線（真實人物那一列）@' + screenW);
  /* 從標題尺下面那一行量起（頂上的聲明與每一筆）：標題尺跟這幾筆無關，44 欄時它本身就多一欄 */
  check(tlPageLines(sampleGame, rows, 0, 1, rows.length).slice(2), '時間線（有真實人物的一頁）@' + screenW);
  capBegin();
  await reportScreen({ ...copy(), log: [], news }, '季度結算');
  check(capEnd(null), '季報業界動態（有真實人物）@' + screenW);
}

/* sampleGame 的拋棄式副本，蓋上 over 的欄位 */
const probeOf = (sampleGame, over) => ({ ...JSON.parse(JSON.stringify(sampleGame)), ...over });

/*
 * 輿論事件的每一版與版本用完那一次縮成的一行，走 opinion.mjs 的 publicEvent 本身：
 * 民意擺在只有那一則的區間（60 民調、80 不要擋路、96 技術樂觀），publicSeen 擺在第 n 次，
 * 從種子 1 往上找第一顆讓那一季真的演出的；畫頁的量那一頁，縮成一行的量結算頁那一行。
 */
async function publicSweep(sampleGame, check) {
  for (const mood of [60, 80, 96]) {
    const at = PUBLIC_EVENTS.findIndex((event) => mood >= event.band[0] && mood <= event.band[1]);
    const times = 2 + (PUBLIC_EVENTS[at].again || []).length;
    for (let nth = 0; nth < times; nth++) {
      for (let seed = 1; seed <= 50; seed++) {
        const probe = probeOf(sampleGame, { mood, peCooldown: 0, log: [], timeline: [], publicSeen: { [at]: nth } });
        let lines = [];
        seedRng(seed);
        capBegin();
        try { await publicEvent(probe); } finally { lines = capEnd(null); unseedRng(); }
        if (probe.peCooldown !== 2) continue;
        check(lines, '輿論事件 ' + at + ' 第 ' + (nth + 1) + ' 次@' + screenW);
        for (const line of probe.log) check(logRows(line, screenW - 5), '輿論事件縮成一行 ' + at + '@' + screenW);
        break;
      }
    }
  }
}

/*
 * 頭銜掛遊戲年（roster.mjs 的 honorOf）的三個畫面，2028、2030、2033 各畫一次：名冊頁（荒川健司、謝云舟、
 * Okonkwo 在名冊上）、招募選單（tier 3 的全部先放進名冊，名單上就是那三位加陳懷德；游標停在每一項各一次）
 * 與三位各自的主動來信。
 */
async function rosterSweep(sampleGame, check) {
  const three = ['arakawa', 'xie', 'okonkwo'].map((id) => ({ ...ROSTER.find((one) => one.id === id) }));
  const tier3 = ROSTER.filter((one) => one.tier === 3).map((one) => ({ ...one }));
  for (const year of [2028, 2030, 2033]) {
    capBegin();
    await rosterScreen(probeOf(sampleGame, { year, staff: three }));
    check(capEnd(null), '名冊頁 ' + year + '@' + screenW);
    const hiring = probeOf(sampleGame, { year, stage: 4, trust: 95, align: 90, coverups: 0, money: 9e9, staff: tier3 });
    const page = hirePage(hiring);
    for (let i = 0; i < page.items.length; i++) {
      check(menuLines(page, page.items, i), '招募選單 ' + year + '@' + screenW);
    }
    for (const member of three) {
      const offer = recruitPage(hiring, member);
      check(menuLines(offer, offer.items, 0), '主動來信 ' + member.id + ' ' + year + '@' + screenW);
    }
  }
}

/*
 * 決定型抉擇（events.mjs 的 decideEvent）的每一頁：金框與後續裡帶 decide 的每一則，46 與 98 欄 ×
 * 車庫、開源、台北、曙光還沒揭露四份探針，量抉擇頁的內文（decideStory）、選單（游標停在每一項各一次）、
 * 每一項的結果頁（decideApply 在拋棄式的探針上跑那一項：內文是那一項的 after、效果行照 fx）。
 * 組頁全走 events.mjs 那幾支，跟遊戲同一份。回傳「N 則、M 頁」。
 */
async function decideSweep(sampleGame, check) {
  /** @type {any[]} 一格是 [事件, 金框或後續] */
  const pool = [...HISTORICS.filter((one) => one.decide).map((one) => [one, '金框']),
    ...Object.values(CHAIN_FOLLOWUPS).filter((one) => one.decide).map((one) => [one, '後續'])];
  const probes = [sampleGame, { ...sampleGame, origin: 'hangzhou' }, { ...sampleGame, origin: 'taipei' },
    { ...sampleGame, dawn: { ...sampleGame.dawn, revealed: false } }];
  const menu = { title: '你要怎麼做？', allowQuit: false, confirm: 'number', back: noBack };
  let pages = 0;
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      for (const [event, how] of pool) for (const probe of probes) {
        const where = '決定型 ' + event.id + ' ' + probe.origin + (probe.dawn.revealed ? '' : '（曙光沒揭露）') +
          '@' + screenW;
        check(decideStory(probe, event, {}, how), where + ' 抉擇頁');
        const items = decideItems(probe, event, how);
        for (let at = 0; at < items.length; at++) {
          check(menuLines(menu, items, at), where + ' 選單');
          const run = JSON.parse(JSON.stringify(probe));
          const page = decideApply(run, event, {}, how, at);
          check(eventLines(page, run, {}, true), where + ' 第 ' + (at + 1) + ' 項結果頁');
        }
        pages += 1 + 2 * items.length;
      }
    });
  }
  return pool.length + ' 則、' + pages + ' 頁';
}

/* 一格事件（小事件、連鎖、金框、對手格）在 probe 上畫出來的標題、內文與考據（考據照開局換字，refOf） */
function cellLines(event, probe) {
  const title = event.title || (typeof event.t === 'function' ? event.t(probe, {}) : event.t);
  const page = ['  ' + C.bold + C.Wht + title + C.reset];
  for (const para of bodyOf(event.b === undefined ? event.body : event.b, probe, {})) {
    for (const row of wrap(para, screenW - 6)) page.push('   ' + row);
  }
  const ref = refOf(probe, event);
  if (ref) for (const row of wrap('考據　' + ref, screenW - 8)) page.push('   ' + C.gray + row + C.reset);
  return page;
}

/*
 * 讀狀態換字的那幾處，每一種狀態各畫一次：里程碑的 again、作證第一與第二次的結算句、按住第一到第三次的結算句、
 * deepfake（車庫沒開源過／杭州）、氣旋那一頁（2031）、grid_curtail（這一季訓練／沒訓練）、
 * early_client（推過產品／沒推過）、cov_l1（作證過／沒作證過）、媒體那一則（出過事故／沒出過）、
 * 磐石那一頁（公開過事故報告／0 份）。
 */
function versionSweep(sampleGame, check) {
  for (const milestone of MILESTONES.filter((one) => one.good.again)) {
    const { again, title } = milestone.good;
    /* 標題跟 good 相同的那一份（mars），標題由 milestoneSweep 量 */
    const page = again.title === title ? [] : ['  ' + C.bold + C.Wht + again.title + C.reset];
    for (const para of again.body) for (const row of wrap(para, screenW - 6)) page.push('   ' + row);
    check(page, '里程碑 ' + milestone.key + '/again@' + screenW);
  }
  for (const testified of [1, 2]) {
    const said = '  ' + testifyLine(probeOf(sampleGame, { testified }), 60);
    check(logRows(said, screenW - 5), '作證第 ' + testified + ' 次@' + screenW);
  }
  for (const oracleHeld of [1, 2, 3]) for (const redteam of [0, 1]) {
    const said = '  ' + heldLine(probeOf(sampleGame, { oracleHeld, acts: { ...sampleGame.acts, redteam } }));
    check(logRows(said, screenW - 5), '按住第 ' + oracleHeld + ' 次（紅隊 ' + redteam + ' 次）@' + screenW);
  }
  /** @type {[any[], string, object[]][]} */
  const cells = [
    [MINOR, 'deepfake_ceo', [{ origin: 'garage', osPicks: [] }, { origin: 'hangzhou', osPicks: [] }]],
    [HISTORICS, 'tenDays', [{ year: 2031 }]],
    [MINOR, 'grid_curtail', [{ lastAction: 'train' }, { lastAction: 'align' }]],
    [CHAINS, 'early_client', [{ acts: { deploy: 1 } }, { acts: {} }]],
    [RIVAL_EVENTS, 'cov_l1', [{ testified: 1 }, { testified: 0 }]],
    [MINOR, 'favorable_error', [{ incidents: 1 }, { incidents: 0 }]],
  ];
  for (const [pool, id, states] of cells) {
    const event = pool.find((one) => one.id === id);
    for (const over of states) {
      check(cellLines(event, probeOf(sampleGame, over)), id + ' ' + JSON.stringify(over) + '@' + screenW);
    }
  }
  /* 磐石那一頁量內文（三格縮排的那幾行）；kicker 與金框那幾行兩種狀態相同，金框在 44 欄是 54 欄寬 */
  for (const openReports of [1, 0]) {
    const story = patronStory(probeOf(sampleGame, { openReports, hardAppeals: 1 }))
      .filter((row) => row.startsWith('   '));
    check(story, '磐石 openReports ' + openReports + '@' + screenW);
  }
}

/* 同一頁第二次起換的版本、讀狀態換字的那幾處與頭銜掛遊戲年的畫面，最窄（44 欄）與最寬（96 欄）各量一次 */
async function repeatSweep(sampleGame, check) {
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      await publicSweep(sampleGame, check);
      await rosterSweep(sampleGame, check);
      versionSweep(sampleGame, check);
    });
  }
}

/* --audit 量的那一局：車庫開局、2033 年第 3 季的中局，曙光計畫已揭露 */
function midgameState() {
  const sampleGame = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  /* alignSeen：儀表板的對齊那一行、結算句的「對齊 ±」都要等它才畫（derive.mjs 的 alignShown） */
  Object.assign(sampleGame, { cap: 62.4, align: 51.9, talent: 88, money: 1240, compute: 96, stage: 5,
    trust: 71, mood: 28, reg: 63, accord: 74, coverups: 2, year: 2033, q: 3, turn: 30, alignSeen: true,
    worldLevel: 6, patron: true, modelName: ORACLE, oracle: true, debt: 41, board: 44, revQ: 2600 });
  sampleGame.staff = [ROSTER[3], ROSTER[6], ROSTER[8], ROSTER[10], ROSTER[15], { ...REID }].map((x) => ({ ...x }));
  sampleGame.dawn.revealed = true; sampleGame.dawn.cap = 55.2;
  sampleGame.timeline = [
    { y: 2031, q: 2, kind: 'minor', text: MINOR[0].t, note: MINOR[0].opts[0].label + '　→　' + '資金 -$12M、安全債 -9、公眾信任 +3、董事會信心 -4' },
    { y: 2032, q: 1, kind: 'chain', text: typeof CHAINS[0].t === 'function' ? CHAINS[0].t(sampleGame) : CHAINS[0].t,
      note: CHAINS[0].opts[2].label + '　→　' + '資金 -$30M、公眾信任 +9、全球監管 +5' },
    { y: 2032, q: 3, kind: 'crimson', text: dawnReportPage(sampleGame, 1).title,
      note: sampleGame.dawn.name + ' 能力 21.3' },
    { y: 2033, q: 1, kind: 'historic', text: ORACLE + ' 發表：最聰明，而且最有把握', note: '就緒度 83%　這一次那句話有數字當證據' },
    { y: 2033, q: 2, kind: 'crimson', text: '沒有簽署全球共管協議', note: '公信力拿去綁住了對手' },
  ];
  recomputeRisk(sampleGame);
  return sampleGame;
}

/*
 * 回聲段落（memory.mjs 的 echo）只在「那個事件先發生過」的狀態下才會出現，
 * 所以探針不能是一個什麼都沒選過的 sampleGame —— 那樣幾百行回聲一行都掃不到，
 * 裡面會炸的展開式 --audit 也看不見。echoIds 的每一個 id 都當成選過第 k 項，
 * k 是 0、1、2 各跑一次，把分支都攤出來；第四組是第一組加上 reckless，
 * 長明三格升級、長明拜訪第一則與 Antecessor 第二級的魯莽版只有它印得出來；
 * 第五組是第一組換成開源那一家，讀開局的回聲（金框 twoSigma 那一行）只有它印得出來。
 */
function echoProbes(sampleGame) {
  const ALL_IDS = echoIds();
  const PROBES = [0, 1, 2].map((k) => {
    const picks = {}; for (const id of ALL_IDS) picks[id] = k;
    const acts = {}; for (const a of ACTIONS) acts[a.id] = 4;
    const marks = {}; for (const key of ['open', 'cover', 'pay', 'mend', 'defer', 'people', 'spend', 'invite', 'quiet']) marks[key] = 8;
    return { ...sampleGame, chose: picks, acts, marks };
  });
  /* 第六組是第一組換成一次紅隊演練都沒做過的局、第七組是上一季剛做過：講到「你們的紅隊」的句子讀狀態換字
     （memory.mjs 的 rtDone、state.rtLast），另一句只有它們印得出來。 */
  PROBES.push({ ...PROBES[0], reckless: true }, { ...PROBES[0], origin: 'hangzhou' },
    { ...PROBES[0], acts: { ...PROBES[0].acts, redteam: 0 } }, { ...PROBES[0], rtLast: sampleGame.turn - 1 });
  return PROBES;
}

/* 一則事件的內文寫在 b 或 body */
const rawBody = (e) => (e.b === undefined ? e.body : e.b);

/*
 * 把一則事件的 body/b 在 probes（echoProbes 那幾組）的所有分支下展開成一份合併的行表。
 * 解開函式一律走 screens.mjs 的 bodyOf —— 這裡再寫一次，兩份就會漂開。
 * 寫死成陣列的那些，每一組探針都給出同一份，收一次就好。
 */
function bodyBranches(e, probes) {
  const rows = [], seen = new Set();
  for (const probe of probes) {
    const bod = bodyOf(rawBody(e), probe, {});
    const key = JSON.stringify(bod);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(...bod);
  }
  return rows;
}

/* 儀表板：照終端現在的高度畫一次、在 30 列的終端畫一次 */
function dashboardSweep(sampleGame, check) {
  check(header(sampleGame), '儀表板(寬)');
  process.env.ROWS = '30';
  check(header(sampleGame), '儀表板(窄)');
  delete process.env.ROWS;
}

/*
 * 行動選單要掃兩種錢，游標在每一項各一次。
 *
 * 有錢的那一份量得到每一項的 hint；**沒錢的那一份量得到「✗ 資金不足（需 …）」**
 * —— 那一行只有在付不起的時候才會被畫出來，印的是 usd() 換算過的當期價碼。
 * 只給一個錢太多的狀態就掃不到它。
 *
 * 項目一律走 loop.mjs 的 actionItems() —— 稽核自己組一份，量到的就不是
 * 玩家看到的那一份（手組的項目會一律 disabled: false）。
 * 回傳有錢那一份的項目，給高度那一段用。
 */
function actionMenuSweep(sampleGame, menuAt, check) {
  const rich = { ...sampleGame, money: 9e9 };
  const broke = { ...sampleGame, cap: 95, align: 82, compute: 240, money: 0 };
  const actItems = actionItems(rich);
  /** @type {[string, any, any[]][]} */
  const purses = [['有錢', rich, actItems], ['沒錢', broke, actionItems(broke)]];
  for (const [who, st, items] of purses) {
    for (let i = 0; i < items.length; i++) check(menuAt(st, items, i), '行動選單' + who + '[' + i + ']');
  }
  return actItems;
}

/*
 * 台北開局的行動選單，游標停在灰項「取得對手的技術情報」上：那一列帶 ❯ 與行內理由，
 * 底下畫閘門那兩行。其他開局沒有這一項灰項，所以要另外造一份。最窄與最寬各量一次。
 * 回傳項目與那一項的位置，給高度那一段用。
 */
async function taipeiMenuSweep(taipei, menuAt, check) {
  const items = actionItems(taipei);
  const at = items.findIndex((it) => it.value === 'espionage');
  for (const cols of [46, 98]) {
    await atCols(cols, async () => { check(menuAt(taipei, items, at), '台北選單@' + screenW); });
  }
  return { items, at };
}

/*
 * 國防部開局的兩種灰項：行動選單的「公開呼籲全球監管」（這一局在世界 L2 以上，那一項在選單上），
 * 與軍事合約那一頁的第 2、3 項（項目走 optionItems，跟 choiceEvent 同一份）。游標停在灰項上，
 * 最窄與最寬各量一次。回傳兩張選單的項目、公開呼籲的位置與軍事合約那一則，給高度那一段用。
 */
async function defenseMenuSweep(defense, menuAt, check) {
  const items = actionItems(defense);
  const at = items.findIndex((it) => it.value === 'appeal');
  const order = MINOR.find((e) => e.id === 'defense_order');
  const orderItems = optionItems(defense, order);
  const orderMenu = { title: '你要怎麼做？', confirm: 'number', allowQuit: false, back: noBack };
  for (const cols of [46, 98]) {
    await atCols(cols, async () => {
      check(menuAt(defense, items, at), '國防部選單@' + screenW);
      for (const pick of [1, 2]) check(menuLines(orderMenu, orderItems, pick), '國防部軍事合約@' + screenW);
    });
  }
  return { items, at, order, orderItems, orderMenu };
}

/*
 * 小事件：每一則的標題、內文、考據，與選單（游標在每一項各一次）。
 * 選單的項目走 optionItems，玩家看到的那一支：價碼要換算成當期幣值，才量得到真正會被印出來的寬度。
 * 底下連鎖、共管、談判與對手那幾支的選單也是。
 */
function minorEventSweep(sampleGame, probes, check) {
  for (const e of MINOR) for (let i = 0; i < e.opts.length; i++) {
    const L = [];
    L.push('  ' + C.bold + C.Wht + (typeof e.t === 'function' ? e.t(sampleGame) : e.t) + C.reset);
    /* b 可以是函式（會依你之前選過什麼改寫），掃的時候要先叫出來 */
    for (const q of bodyBranches(e, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    if (e.ref) for (const l of wrap('考據　' + e.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '小事件 ' + e.id);
    check(menuLines({ title: '你要怎麼做？' }, optionItems(sampleGame, e), i), '小事件選項 ' + e.id);
  }
}

/* 連鎖起始頁：每一則的內文、考據，與選單（游標在第一項） */
function chainSweep(sampleGame, probes, check) {
  for (const e of CHAINS) {
    const L = [];
    for (const q of bodyBranches(e, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    if (e.ref) for (const l of wrap('考據　' + e.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '連鎖 ' + e.id);
    check(menuLines({ title: '你要怎麼做？' }, optionItems(sampleGame, e), 0), '連鎖選項 ' + e.id);
  }
}

/* 共管簽成之後的事件：每一則的標題、內文、考據，與選單（游標在第一項） */
function pactSweep(sampleGame, probes, check) {
  for (const e of PACT_EVENTS) {
    const t = typeof e.t === 'function' ? e.t(sampleGame) : e.t;
    const L = ['  ' + C.bold + C.Wht + t + C.reset];
    for (const q of bodyBranches(e, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    if (e.ref) for (const l of wrap('考據　' + e.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '共管 ' + e.id);
    check(menuLines({ title: '你要怎麼做？' }, optionItems(sampleGame, e), 0), '共管選項 ' + e.id);
  }
}

/* 共管談判的事件：每一則的標題、內文、考據，與選單（游標在第一項） */
function talkSweep(sampleGame, probes, check) {
  for (const e of TALK_EVENTS) {
    const L = ['  ' + C.bold + C.Wht + e.t + C.reset];
    for (const q of bodyBranches(e, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    if (e.ref) for (const l of wrap('考據　' + e.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '談判 ' + e.id);
    check(menuLines({ title: '你要怎麼做？' }, optionItems(sampleGame, e), 0), '談判選項 ' + e.id);
  }
}

/* 共管進度走到每一階段的那一頁：標題、內文與考據 */
function accordStageSweep(check) {
  for (const e of ACCORD_STAGES) {
    const L = ['  ' + C.bold + C.Wht + e.title + C.reset];
    for (const q of e.body) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    for (const l of wrap('考據　' + e.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '共管階段 ' + e.at);
  }
}

/* 後續：每一則的標題、內文與考據 */
function followupSweep(sampleGame, probes, check) {
  for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) {
    const t = typeof f.t === 'function' ? f.t(sampleGame, {}) : f.t;
    const L = ['  ' + C.bold + C.Wht + t + C.reset];
    for (const q of bodyBranches(f, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    if (f.ref) for (const l of wrap('考據　' + f.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    check(L, '後續 ' + k);
  }
}

/* 對手升級格與拜訪格：每一則的標題、內文、考據，與選單（游標在每一項各一次） */
function rivalEventSweep(sampleGame, probes, check) {
  /** @type {[string, any[]][]} */
  const rivalPools = [['對手', RIVAL_EVENTS], ['拜訪', RIVAL_VISITS]];
  for (const [tag, pool] of rivalPools) for (const e of pool) {
    const title = typeof e.t === 'function' ? e.t(sampleGame, {}) : e.t;
    const page = ['  ' + C.bold + C.Wht + title + C.reset];
    for (const para of bodyBranches(e, probes)) for (const row of wrap(para, screenW - 6)) page.push('   ' + row);
    if (e.ref) for (const row of wrap('考據　' + e.ref, screenW - 8)) page.push('   ' + C.gray + row + C.reset);
    check(page, tag + ' ' + e.id);
    for (let i = 0; i < e.opts.length; i++) {
      check(menuLines({ title: '你要怎麼做？' }, optionItems(sampleGame, e), i), tag + '選項 ' + e.id);
    }
  }
}

/*
 * 選項的結算句（fx 的回傳值）走的是不折行的 out()，實測最寬的一條 141 欄。
 * 每一條被終端硬折的結算句都讓 paint() 從最上面多砍一行，先消失的是儀表板 ——
 * 少掃這一項，「超寬的行：0」在結算句上就證明不了任何事。
 *
 * 跑 fx 要拿一個拋棄式的狀態 —— 它們會真的改 state。
 */
function fxSweep(sampleGame, check) {
  /** @type {[string, any[]][]} */
  const FX_POOLS = [
    ['小事件', MINOR], ['連鎖', CHAINS], ['後續', Object.values(CHAIN_FOLLOWUPS)],
    ['公約履約', PACT_EVENTS], ['談判', TALK_EVENTS],
    ['對手', RIVAL_EVENTS], ['拜訪', RIVAL_VISITS],
  ];
  for (const [tag, pool] of FX_POOLS) {
    for (const [at, event] of pool.entries()) {
      for (const [k, opt] of (event.opts || []).entries()) {
        if (typeof opt.fx !== 'function') continue;
        const probe = JSON.parse(JSON.stringify(sampleGame));
        probe.log = [];
        let ret = '';
        try { ret = opt.fx(probe, {}) || ''; } catch { continue; }
        const lines = [typeof ret === 'string' ? ret : '', ...probe.log].filter(Boolean);
        for (const line of lines) {
          check(logRows(line, screenW - 5), tag + ' ' + (event.id || at) + ' 選項' + (k + 1));
        }
      }
    }
  }
}

/* 每一位傳奇人物的銘牌 */
function nameplateSweep(check) {
  for (const L0 of LEGENDS) {
    /* 結局頁畫銘牌用的就是這一支 —— 自己再寫一遍就會量到玩家看不到的東西 */
    check(nameplateLines(L0.m), '傳奇銘牌 ' + L0.id);
  }
}

/* 三級事故：每一則的標題與內文 */
function incidentSweep(sampleGame, check) {
  for (const tier of [1, 2, 3]) for (const e of INCIDENTS[tier]) {
    const L = ['  ' + C.bold + C.Wht + e.t + C.reset];
    for (const q of bodyOf(e.b, sampleGame, {})) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    check(L, '事故L' + tier);
  }
}

/*
 * 歷史級金框：全遊戲規格最高的一頁。
 * 標題走 goldBox，不會折行，所以它是這裡最容易超寬的東西。
 */
function historicSweep(sampleGame, probes, check) {
  for (const h of HISTORICS) {
    const L = goldBox(['★  ' + h.title], '  ');
    L.push('  ' + C.gold + C.bold + '◆ ' + h.kicker + C.reset);
    for (const q of bodyBranches(h, probes)) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    const fx = h.fx({ ...sampleGame, seen: { ...sampleGame.seen }, pending: [], goodDeeds: [] });
    for (const f of (Array.isArray(fx) ? fx : [fx])) for (const l of wrap(String(f), screenW - 6)) L.push('   ' + l);
    for (const l of wrap('考據　' + h.ref, screenW - 8)) L.push('   ' + C.gray + l + C.reset);
    for (const t of frameTl(h)) L.push('   ' + t);
    check(L, '金框 ' + h.id);
  }
}

/* 能力里程碑：好、壞兩版的標題與內文 */
function milestoneSweep(check) {
  for (const m of MILESTONES) for (const kind of ['good', 'bad']) {
    const e = m[kind]; const L = ['  ' + C.bold + C.Wht + e.title + C.reset];
    for (const q of e.body) for (const l of wrap(q, screenW - 6)) L.push('   ' + l);
    check(L, '里程碑 ' + m.key + '/' + kind);
  }
}

/* 三頁一次性的解說。走 screens.mjs 的 eventLines、帶 eventScreen 那個旗標，量到的才是玩家看到的那一份 */
function explainerSweep(sampleGame, check) {
  check(eventLines(alignUnlockPage(), sampleGame, {}, true), '對齊解鎖');
  check(eventLines(riskRevealPage(sampleGame), sampleGame, {}, true), '風險揭露');
  check(eventLines(redteamUnlockPage(), sampleGame, {}, true), '紅隊解鎖');
}

/* 公信力把共管關在門外的那一頁，與善意回報第三頁（那封信：完整開源那一句兩種名次各一筆、另一件事一筆），最窄與最寬各量一次 */
async function credibilityAndGraceSweep(sampleGame, check) {
  const deeds = { ...sampleGame, goodDeeds: [{ y: 2031, q: 4, deed: fullDeed(2, '第二強') }, { y: 2033, q: 2, deed: fullDeed(6, '第六強') },
    { y: 2034, q: 1, deed: '把包括自己在內的內部評估報告，全部交給了記者' }] };
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      check(eventLines(credDoorsPage(), sampleGame, {}, true), '公信力那一頁@' + screenW);
      check(cellLines(GRACE_CHAIN.find((one) => one.key === 'g3'), deeds), '善意回報第三頁@' + screenW);
    });
  }
}

/* 那個國家計畫的第一份簡報（深紅框）：組頁走 dawn.mjs 的 dawnReportPage，最窄與最寬各量一次 */
async function dawnReportSweep(sampleGame, check) {
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      check(eventLines(dawnReportPage(sampleGame, 1), sampleGame, {}, true), '曙光第一份簡報@' + screenW);
    });
  }
}

/*
 * 共管到 100 的兩頁：組頁走 accord.mjs 的 accordAskPage / accordRefusePage，最窄與最寬各量一次。
 * 決定頁量儀表板以下那幾行與選單（游標在第 1、第 2 項各一次）。回傳決定頁，給高度那一段用。
 */
async function accordAskSweep(sampleGame, check) {
  const ask = accordAskPage(sampleGame);
  for (const cols of [46, 98]) {
    await atCols(cols, () => {
      check(ask.story(), '共管簽署決定頁@' + screenW);
      for (const at of [0, 1]) check(menuLines(ask, ask.items, at), '共管簽署決定頁@' + screenW);
      check(eventLines(accordRefusePage(), sampleGame, {}, true), '共管不簽頁@' + screenW);
    });
  }
  return ask;
}

/*
 * 結局頁掃的是整頁，不只是 body 那幾段敘事 ——
 * 評級、統計、難度、評語、回顧與「你沒有走到的那些」也都在這一頁上。
 */
async function endingSweep(check) {
  for (const key of Object.keys(ENDINGS)) check(await collectEnding(key), '結局頁 ' + key);
  const held = (probe) => ({ ...probe, dawn: { ...probe.dawn, pendingDoom: true } });
  check(await collectEnding('AUTHORITARIAN', held), '結局頁 AUTHORITARIAN（曙光那一份沒有授權）');
  /* 本文講到你們紅隊報告的結局（noRt）：endingProbe 一次紅隊都沒做過、印的是另一句，做過一次的那一版另外量 */
  const rtOnce = (probe) => ({ ...probe, acts: { ...probe.acts, redteam: 1 } });
  for (const key of Object.keys(ENDINGS).filter((one) => ENDINGS[one].noRt)) {
    check(await collectEnding(key, rtOnce), '結局頁 ' + key + '（做過紅隊）');
  }
}

/* 隱藏事件 the_one_you_let_go 與日內瓦那兩頁讀紅隊的兩句（genevaRt）：沒做過與做過各量一次 */
function redteamWordSweep(sampleGame, check) {
  const letGo = SECRETS.find((one) => one.id === 'the_one_you_let_go');
  for (const redteam of [0, 1]) {
    const probe = { ...sampleGame, acts: { ...sampleGame.acts, redteam } };
    check(cellLines(letGo, probe), '隱藏事件 the_one_you_let_go（紅隊 ' + redteam + ' 次）');
    for (const key of ['safe', 'flag']) {
      check(wrap(genevaRt(probe, key), screenW - 6).map((row) => '   ' + row), '日內瓦 ' + key + '（紅隊 ' + redteam + ' 次）');
    }
  }
}

/*
 * 業界動態：季度結算的那一層。它是唯一一種自己帶色碼、又沒有固定上限的敘事，
 * 少掃這一項那一層超寬就不會變紅字。
 * 渲染一定要走 screens.mjs 的 newsRows()，前綴自己再寫一次就會量到
 * 玩家看不到的東西。
 */
function newsSweep(sampleGame, check) {
  for (const n of collectNews()) check(newsRows(n.text, screenW - 8), '業界動態 ' + n.from);
  /* 對手動態的四層、第三級解散句與完整開源那一季的回應：collectNews 的探針 rel 全是 0，只抽得到第零層，
     開源提案又不在它跑的 tick 裡。照 tickRivals 推的形狀（灰色、名字、空格、句子）組成一則，一樣走 newsRows()。 */
  for (const rival of sampleGame.rivals) {
    const pool = [...RIVAL_NEWS[rival.key].flat(), RIVAL_GONE3[rival.key], ...(RIVAL_OS_REPLY[rival.key] || [])];
    for (const said of pool.filter(Boolean)) {
      check(newsRows(C.gray + rival.name + ' ' + said + C.reset, screenW - 8), '對手動態 ' + rival.key);
    }
  }
  /* 那個國家計畫的業界動態：collectNews 的探針抽不滿通用與三層，照 tickDawn 推的形狀（深紅、名字、空格、句子）逐句組成一則 */
  for (const said of [DAWN_NEWS.any, ...DAWN_NEWS.tiers].flat()) {
    check(newsRows(C.Red + sampleGame.dawn.name + C.reset + ' ' + said, screenW - 8), '曙光動態');
  }
}

/* 團隊名冊；帶 --show 就把畫出來的那幾行也印出來 */
async function rosterScreenSweep(sampleGame, check) {
  capBegin(); await rosterScreen(sampleGame); const rl = capEnd(null); check(rl, '團隊名冊');
  if (ARGV.includes('--show')) rl.forEach((l) => console.log(l));
}

/* 對手頁在最窄（44 欄）與最寬（96 欄）兩個版面各畫五份探針 */
async function rivalScreenSweep(sampleGame, check) {
  for (const cols of [46, 98]) for (const probe of rivalProbes(sampleGame)) {
    await atCols(cols, async () => { capBegin(); await rivalScreen(probe); check(capEnd(null), '對手頁@' + screenW); });
  }
}

/* 文獻資料庫：每一組的標題、出處、作者與簡介 */
function refsSweep(check) {
  for (const g of REFS) {
    const L = [];
    /* 跟 refs.mjs 畫的一樣（標題＋右靠的出處、作者、簡介），
       否則量到的寬度不是玩家看到的 */
    for (const it of g.items) {
      const id = (it.url && it.url.match(/arxiv\.org\/abs\/(.+)$/) || [])[1];
      const meta = [it.at, id ? 'arXiv:' + id : ''].filter(Boolean).join(' · ');
      /* 標題留完整的（那是查得到的那個名字），但顯示不下的時候砍掉冒號後的副標 ——
         副標通常是說明，而說明本來就在下面那幾行。還是太長才 fit()。 */
      let ti = it.t;
      if (displayWidth(ti) > screenW - 4) ti = ti.split(/[:：]/)[0].trim();
      if (displayWidth(ti) > screenW - 4) ti = fit(ti, screenW - 4);
      L.push('  ' + C.bold + link(it.url, ti) + C.reset);
      const sub = [it.by, meta].filter(Boolean).join(' · ');
      if (sub) L.push('  ' + C.gray + fit(sub, screenW - 4) + C.reset);
      for (const l of wrap(it.d, screenW - 8)) L.push('      ' + l);
    }
    check(L, '考據 ' + g.g);
  }
}

/* 時間線：sampleGame 的五筆，加上四位真實人物那一筆（real 的彩虹框與金框，字讀 advisorTl 與頭銜）；畫法走 tlEntryLines */
function timelineSweep(sampleGame, check) {
  const tlL = [];
  for (const entry of [...sampleGame.timeline, ...realTimeline()]) tlL.push(...tlEntryLines(entry));
  check(tlL, '時間線');
}

/*
 * 時間線的每一頁都要放得進終端。paint() 是從**上面**砍的 —— 一頁太高的話，
 * 排在頁首的金框與彩虹框會整個消失，沒有任何徵兆（Jeff Dean 那個就是）。
 * 九種終端高度各分頁一次，回傳給 --audit 印的那一句：都放得下，或哪幾種高度放不下。
 */
function timelinePagingNote(sampleGame) {
  const tlWorst = [];
  for (const kind of Object.keys(TL_STYLE)) {
    for (let i = 0; i < 4; i++) {
      tlWorst.push({ y: 2026 + i, q: (i % 4) + 1, kind,
        text: '這是一個長度接近上限的事件敘述，用來把單行撐到最寬',
        note: '而這是它底下那一行附註，通常也不短' });
    }
  }
  /* 同一份每三筆一筆帶 real 再量一次：有 real 的那一頁頂上多一行聲明，那一行也要算進分頁 */
  const tlWorstReal = tlWorst.map((entry, at) => (at % 3 ? entry : { ...entry, real: true }));
  const tlBad = [];
  for (const rws of [22, 24, 26, 28, 30, 36, 44, 50, 60]) {
    process.env.ROWS = String(rws);
    const menuH = menuBodyH(3);
    let worst = 0;
    for (const rows of [tlWorst, tlWorstReal]) {
      const pgs = tlPaginate(rows, tlBudget());
      pgs.forEach((p, i) => {
        worst = Math.max(worst, tlPageLines(sampleGame, p, i, pgs.length, rows.length).length + menuH);
      });
    }
    if (worst > rws - 1) tlBad.push(rws + ' 列：單頁最高 ' + worst + ' 行，超出 ' + (worst - (rws - 1)));
    delete process.env.ROWS;
  }
  return tlBad.length
    ? '✗ ' + tlBad.length + ' 種終端高度放不下　' + tlBad.join('　')
    : '✓ 22~60 列都放得下（' + tlWorst.filter((e) => tlRowH(e) === 6).length + ' 個金框的最壞情況）';
}

/* 印核心狀態那幾項在六種終端高度下還在不在儀表板上；itemCount 是行動選單的項數，儀表板分得到幾行要扣掉選單 */
function printMissingCoreRows(sampleGame, itemCount) {
  console.log('核心狀態在各終端高度下的完整性：');
  for (const rws of [22, 24, 26, 30, 36, 44]) {
    process.env.ROWS = String(rws);
    const L = header(sampleGame, menuBudget(itemCount, true, ACT_TAG_ROWS)).map((x) => strip(x));
    const need = ['資金', '能力', '對齊', '風險', '民意', '公眾信任', '對手'];
    /* 協議那一行是核心狀態（揭露過、共管推過的局才畫）：探針那一局畫它，就要在每一個高度都在 */
    if (sampleGame.dawn.revealed && !sampleGame.accordRefused &&
      (sampleGame.accord > 0 || sampleGame.accordPeak > 0)) need.push('協議');
    const miss = need.filter((k) => !L.some((l) => l.indexOf(k) >= 0));
    console.log('  ' + String(rws).padStart(2) + ' 列：儀表板 ' + String(L.length).padStart(2) +
      ' 行　' + (miss.length ? '✗ 缺少 ' + miss.join('、') : '✓ 核心狀態完整'));
    delete process.env.ROWS;
  }
}

/* 印儀表板只分得到 5、8、12 行時各留哪幾行 */
function printShortDashboard(sampleGame) {
  console.log('極窄終端下保留的儀表板內容（只給它 5、8、12 行時各留哪幾行；核心那幾行一定留，放不下也印）：');
  for (const b of [5, 8, 12]) {
    console.log('  給 ' + b + ' 行：');
    header(sampleGame, b).forEach((l) => console.log('    ' + strip(l)));
  }
}

/* 儀表板幾行。底下名字以 Heights 結尾的每一支都一樣：回傳的一格是 [畫面的名字, 幾行]，由 printHeights 印 */
function dashboardHeights(sampleGame) {
  const rows = [['儀表板(寬)', header(sampleGame).length]];
  process.env.ROWS = '30'; rows.push(['儀表板(窄)', header(sampleGame).length]); delete process.env.ROWS;
  return rows;
}

/* 四份行動選單在四種終端高度各幾行；menus 一格是 [名字, 那一局, 選單的項目, 游標停在第幾項] */
function menuHeights(menus) {
  const rows = [];
  for (const [name, st, items, at] of menus) {
    for (const rws of [24, 30, 40, 50]) {
      process.env.ROWS = String(rws);
      const hl = menuLines({ compact: true, titleOptional: true,
        header: () => header(st, menuBudget(items.length, true, ACT_TAG_ROWS)),
        title: 'x', desc: ['y'] }, items, at).length;
      rows.push([name + '@' + rws + '列', hl]);
      delete process.env.ROWS;
    }
  }
  return rows;
}

/* 軍事合約那一頁，游標停在灰掉的第 2 項；header 是 choiceEvent 在那個列數會給的那一份 */
function defenseOrderHeights(defense, { order, orderItems, orderMenu }) {
  const rows = [];
  for (const rws of [24, 30, 40, 50]) {
    process.env.ROWS = String(rws);
    const hl = menuLines({ ...orderMenu, header: () => choiceHead(defense, order) }, orderItems, 1).length;
    rows.push(['國防部軍事合約@' + rws + '列', hl]);
    delete process.env.ROWS;
  }
  return rows;
}

/* 台北證明之前的招募選單（三位都在名單上，游標在第一位），header 是 hireMenu 的狀態條 */
function hireHeights(taipei) {
  const rows = [];
  const tpHire = hirePage(taipei);
  for (const rws of [24, 30, 40, 50]) {
    process.env.ROWS = String(rws);
    const hl = menuLines({ ...tpHire, header: () => statusStrip(taipei) }, tpHire.items, 1).length;
    rows.push(['台北招募選單@' + rws + '列', hl]);
    delete process.env.ROWS;
  }
  return rows;
}

/* 放不下會自動分頁的整頁畫面：團隊名冊、對手頁、結算頁、規則說明、曙光第一份簡報、共管到 100 的兩頁（ask 是決定頁） */
async function screenHeights(sampleGame, ask) {
  const rows = [];
  capBegin(); await rosterScreen(sampleGame); rows.push(['團隊名冊', capEnd(null).length]);
  capBegin(); await rivalScreen(rivalProbes(sampleGame)[0]); rows.push(['對手頁', capEnd(null).length]);
  rows.push(['結算頁', collectAftermath('UNITED', 'helion', true).length]);
  capBegin(); await rulesScreen(sampleGame); rows.push(['規則說明', capEnd(null).length]);
  rows.push(['曙光第一份簡報', eventLines(dawnReportPage(sampleGame, 1), sampleGame, {}, true).length]);
  /* 決定頁量狀態條接內文、不分頁的那一幀；放不下時 askKey 先翻內文（跟第 41 條那兩頁同一個畫法）。
     不簽頁由 eventScreen 自己分頁 */
  rows.push(['共管簽署決定頁', menuLines({ ...ask, header: ask.head }, ask.items, 0).length]);
  rows.push(['共管不簽頁', eventLines(accordRefusePage(), sampleGame, {}, true).length]);
  return rows;
}

/* 事件、里程碑與結局各池裡最高的那一頁幾行 */
function tallestHeights(sampleGame, probes) {
  const evH = (e) => {
    let n = header(sampleGame).length + 6;
    /* 高度取每一組探針裡最高的那一個 —— 回聲會讓同一頁變長。
       寫死成陣列的那些，每一組探針都給出同一份，取 max 的結果一樣。 */
    let n0 = 0;
    for (const probe of probes) {
      const bod = bodyOf(rawBody(e), probe, {});
      n0 = Math.max(n0, bod.reduce((a, q) => a + wrap(q, screenW - 6).length, 0));
    }
    n += n0;
    if (e.real) n += 2;
    if (e.ref) n += wrap('考據　' + e.ref, screenW - 8).length + (e.real ? 0 : 1);
    if (e.opts) n += e.opts.length + 5;
    return n;
  };
  return [
    ['小事件(最高)', Math.max(...MINOR.map(evH))],
    ['連鎖(最高)', Math.max(...CHAINS.map(evH))],
    ['共管事件(最高)', Math.max(...PACT_EVENTS.map(evH))],
    ['後續(最高)', Math.max(...Object.values(CHAIN_FOLLOWUPS).map(evH))],
    ['里程碑(最高)', Math.max(...MILESTONES.flatMap((m) => [evH(m.good), evH(m.bad)]))],
    ['結局(最高)', Math.max(...Object.values(ENDINGS).map((e) => e.body.reduce((a, q) => a + wrap(q, screenW - 6).length, 0) + 14))],
  ];
}

/* 開源提案三頁：太高的話 openSourceEvent 自己先翻頁 */
const openSourceHeights = (probes) => [1, 2, 3].map((n) => ['開源提案第 ' + n + ' 次', osHeight(probes, n)]);

/* 印每一格高度，帶「@N列」的那幾格判放不放得下 */
function printHeights(heights) {
  const PAGED = ['團隊名冊', '對手頁', '結算頁', '規則說明', '曙光第一份簡報', '共管簽署決定頁', '共管不簽頁', '小事件(最高)', '連鎖(最高)', '共管事件(最高)', '後續(最高)', '里程碑(最高)', '結局(最高)',
    '開源提案第 1 次', '開源提案第 2 次', '開源提案第 3 次'];
  /* 「@N列」那幾格的標準是 N − 1 行：paint() 只留 termRows() - 1 行，多的從上面砍 */
  for (const [k, v] of heights) {
    const m = /@(\d+)列/.exec(k);
    const note = m ? (v <= +m[1] - 1 ? '  ✓ 放得下' : '  ← 超出 ' + (v - (+m[1] - 1)) + ' 行')
                   : (PAGED.includes(k) ? '  （自動分頁，不受限）' : '');
    console.log('  ' + pad(k, 18) + String(v).padStart(3) + ' 行' + note);
  }
}

/* 印超寬的每一行；bad 一格是 [哪一份的第幾行, 幾欄, 那一行的字]。印過的「哪一份的第幾行」超過四十個之後，重複的不再印 */
function printTooWide(bad) {
  if (bad.length) console.log('超寬的那幾行（實際幾欄、哪一份的第幾行、那一行的字；@ 後面是版面寬度）：');
  const seen = new Set();
  for (const [w0, w1, t] of bad) {
    const k = w0.replace(/\[\d+\]/, '');
    if (seen.has(k) && seen.size > 40) continue;
    seen.add(k);
    console.log('  ' + String(w1).padStart(3) + '欄  ' + w0 + '  ' + t.slice(0, 60));
  }
}

/*
 * --audit：先跑名字以 Sweep 結尾的那幾支，把頁面畫出來，超過版面寬度的行收進 bad；再印超寬的行數、時間線分頁、
 * 核心狀態、各畫面高度，最後印超寬的是哪幾行。check(行, 哪一份) 量寬度，cap(哪一份, 畫面) 把整支畫面跑起來再量，
 * menuAt(局, 項目, 游標停在第幾項) 畫行動選單。
 */
export async function runAudit() {
  setNoPause(true);
  const sampleGame = midgameState();
  const probes = echoProbes(sampleGame);
  const bad = [];
  const check = (lines, where) => {
    lines.forEach((l, i) => {
      const w = displayWidth(strip(l));
      if (w > screenW) bad.push([where + ' 第 ' + (i + 1) + ' 行', w, strip(l)]);
    });
  };
  const cap = async (where, fn) => { capBegin(); await fn(); check(capEnd(null), where); };
  const menuAt = (st, items, i) => menuLines({
    header: () => header(st),
    title: dateStr(st) + '：這一季，你要做什麼？',
    desc: ['民意：' + moodWord(st.mood)[1] + '　　你的地位：' + stageName(st.origin, st.stage, stageOpened(st))],
  }, items, i);

  dashboardSweep(sampleGame, check);
  const actItems = actionMenuSweep(sampleGame, menuAt, check);
  const taipei = { ...sampleGame, origin: 'taipei' };
  const taipeiMenu = await taipeiMenuSweep(taipei, menuAt, check);
  const defense = { ...sampleGame, origin: 'defense' };
  const defenseMenu = await defenseMenuSweep(defense, menuAt, check);
  await treatySweep(sampleGame, menuAt, check);
  const hangzhou = { ...sampleGame, origin: 'hangzhou' };
  const hz = await hangzhouSweep(hangzhou, menuAt, check);
  await taipeiSweep(taipei, check);
  await taipeiWordSweep(taipei, check);
  await taipeiHireSweep(taipei, menuAt, check);
  await taipeiActSweep(taipei, menuAt, check);
  minorEventSweep(sampleGame, probes, check);
  chainSweep(sampleGame, probes, check);
  pactSweep(sampleGame, probes, check);
  talkSweep(sampleGame, probes, check);
  accordStageSweep(check);
  followupSweep(sampleGame, probes, check);
  rivalEventSweep(sampleGame, probes, check);
  fxSweep(sampleGame, check);
  nameplateSweep(check);
  /* 傳奇人物的頁面是全遊戲最長的幾頁：到來那三頁（抉擇、收下之後、婉拒）由 personSweep 量 */
  personSweep(sampleGame, check);
  incidentSweep(sampleGame, check);
  historicSweep(sampleGame, probes, check);
  /* 決定型抉擇的抉擇頁、選單與每一項的結果頁（historicSweep 只畫內文與第一項的效果）；探針帶回聲 */
  const decideNote = await decideSweep(probes[0], check);
  milestoneSweep(check);
  explainerSweep(sampleGame, check);
  await credibilityAndGraceSweep(sampleGame, check);
  await dawnReportSweep(sampleGame, check);
  const ask = await accordAskSweep(sampleGame, check);
  /* 第 41 條：組頁走 accord.mjs 的 haltAskPage / haltPressPage / haltHoldPage，探針是簽約中的 sampleGame */
  await haltSweep({ ...sampleGame, united: true, pact: 60 }, check);
  /* 開源提案三頁：組頁走 opensource.mjs 的 openSourcePage，領先很大、小幅領先、不領先三支 × 上一次選擇的四個值；
     開源那一家另一份（灰項照 OS_BARRED，學術機構那一項領先超過 OS_GATED_OPEN 的門檻時不灰；多一段） */
  const osAt = osProbes(sampleGame).concat(osProbes(hangzhou));
  await osSweep(osAt, check);
  await endingSweep(check);
  redteamWordSweep(sampleGame, check);
  newsSweep(sampleGame, check);
  await rosterScreenSweep(sampleGame, check);
  await rivalScreenSweep(sampleGame, check);
  /* 結算頁：兩個版面 × 每一種局面，同時數 RIVAL_AFTERMATH 的每一段有沒有在某一頁上印出來 */
  const aftermath = await aftermathSweep(check);
  await cap('規則說明', () => rulesScreen(sampleGame));
  refsSweep(check);
  timelineSweep(sampleGame, check);
  await advisorSweep(sampleGame, check);
  await repeatSweep(sampleGame, check);
  const pagingNote = timelinePagingNote(sampleGame);

  console.log('版面寬度上限 ' + screenW + ' 欄。超寬的行：' + bad.length);
  console.log('時間線分頁：' + pagingNote);
  console.log('結算頁段落：' + aftermath.note);
  console.log('決定型抉擇：' + decideNote);
  console.log('');
  printMissingCoreRows(sampleGame, actItems.length);
  console.log('');
  printShortDashboard(sampleGame);
  console.log('');
  console.log('各畫面高度（行數）：');
  /* 台北那一份游標停在偷情報上、國防部那一份停在公開呼籲上、開源那一家那一份停在出口管制上（都是灰項），
     量的是灰項也畫說明之後的高度 */
  /** @type {[string, any, any[], number][]} */
  const menus = [['行動選單', sampleGame, actItems, 0], ['台北選單', taipei, taipeiMenu.items, taipeiMenu.at],
    ['國防部選單', defense, defenseMenu.items, defenseMenu.at], ['開源選單', hangzhou, hz.items, hz.at]];
  const H = [...dashboardHeights(sampleGame), ...menuHeights(menus), ...defenseOrderHeights(defense, defenseMenu),
    ...hireHeights(taipei), ...await screenHeights(sampleGame, ask), ...tallestHeights(sampleGame, probes),
    ...openSourceHeights(osAt)];
  printHeights(H);
  printTooWide(bad);
}
